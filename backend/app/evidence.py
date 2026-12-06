import re

from app.schemas import (
    CATEGORY_LABELS,
    DecisionCategory,
    EvidenceSpan,
    EvidenceStats,
    Finding,
    LLMExtractionItem,
    Priority,
)
from app.vague_terms import VagueTermRule, detect_vague_terms

CATEGORY_PRIORITY: dict[DecisionCategory, Priority] = {
    "pages": "high",
    "features": "high",
    "deadline": "high",
    "definition_of_done": "high",
    "project_type": "medium",
    "content": "medium",
    "design_direction": "medium",
    "responsibilities": "low",
}


def priority_for_category(category: DecisionCategory) -> Priority:
    return CATEGORY_PRIORITY.get(category, "medium")


def verify_quote(normalized_text: str, quote: str) -> EvidenceSpan | None:
    """
    Verify that `quote` exists in `normalized_text`.
    Returns an EvidenceSpan pointing to the exact slice in `normalized_text`, or None.
    """
    cleaned_quote = quote.strip()
    if not cleaned_quote:
        return None

    # 1. Exact case-sensitive match
    idx = normalized_text.find(cleaned_quote)
    if idx != -1:
        end = idx + len(cleaned_quote)
        return EvidenceSpan(
            quote=normalized_text[idx:end],
            start=idx,
            end=end,
            verified=True,
        )

    # 2. Case-insensitive & whitespace-flexible match, returning the exact original slice
    tokens = cleaned_quote.split()
    if not tokens:
        return None

    pattern = r"\s+".join(re.escape(tok) for tok in tokens)
    match = re.search(pattern, normalized_text, flags=re.IGNORECASE)
    if match:
        exact_slice = normalized_text[match.start() : match.end()]
        return EvidenceSpan(
            quote=exact_slice,
            start=match.start(),
            end=match.end(),
            verified=True,
        )

    return None


def _spans_overlap(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    return max(a_start, b_start) < min(a_end, b_end)


def verify_and_build_findings(
    normalized_text: str,
    raw_items: list[LLMExtractionItem],
) -> tuple[list[Finding], list[Finding], list, EvidenceStats, list[str]]:
    """
    Verify all extracted quotes, downgrade unsupported Confirmed items,
    drop unverified Unclear items, and merge deterministic vague-term rules.
    """
    vague_hits, vague_rules = detect_vague_terms(normalized_text)
    vague_phrases_lower = {hit.phrase.lower() for hit in vague_hits}

    confirmed: list[Finding] = []
    unclear: list[Finding] = []
    warnings: list[str] = []
    downgraded_count = 0
    dropped_unclear_count = 0

    for item in raw_items:
        span = verify_quote(normalized_text, item.evidence_quote)
        cat_label = CATEGORY_LABELS[item.category]
        priority = priority_for_category(item.category)

        if span is None:
            # Rule: Confirmed items can NEVER exist without a verified quote.
            if item.status == "confirmed":
                downgraded_count += 1
                unclear.append(
                    Finding(
                        id="",
                        status="unclear",
                        title=item.title,
                        description=item.description,
                        category=item.category,
                        category_label=cat_label,
                        priority=priority,
                        evidence=None,
                        reason=(
                            "Quote could not be verified verbatim in the client request; "
                            "downgraded from Confirmed to Unclear."
                        ),
                        downgraded=True,
                    )
                )
            else:
                dropped_unclear_count += 1
            continue

        # Rule: If an item was marked Confirmed, but its quote is strictly a vague phrase
        # (or a deadline/design claim built only on vague wording), downgrade it to Unclear.
        quote_lower = span.quote.strip().lower()
        is_purely_vague = quote_lower in vague_phrases_lower
        contains_vague_in_subjective_cat = item.category in (
            "deadline",
            "design_direction",
        ) and any(
            _spans_overlap(span.start, span.end, vt.start, vt.end)
            for vt in vague_hits
        )

        if item.status == "confirmed" and (
            is_purely_vague or contains_vague_in_subjective_cat
        ):
            downgraded_count += 1
            unclear.append(
                Finding(
                    id="",
                    status="unclear",
                    title=item.title,
                    description=item.description,
                    category=item.category,
                    category_label=cat_label,
                    priority=priority,
                    evidence=span,
                    reason=item.reason
                    or "Contains vague wording requiring client clarification (downgraded to Unclear).",
                    downgraded=True,
                )
            )
            continue

        if item.status == "confirmed":
            confirmed.append(
                Finding(
                    id="",
                    status="confirmed",
                    title=item.title,
                    description=item.description,
                    category=item.category,
                    category_label=cat_label,
                    priority=priority,
                    evidence=span,
                    reason=None,
                    downgraded=False,
                )
            )
        else:
            unclear.append(
                Finding(
                    id="",
                    status="unclear",
                    title=item.title,
                    description=item.description,
                    category=item.category,
                    category_label=cat_label,
                    priority=priority,
                    evidence=span,
                    reason=item.reason or "Wording requires clarification.",
                    downgraded=False,
                )
            )

    # Merge deterministic vague terms not already covered by an Unclear finding
    for hit, rule in zip(vague_hits, vague_rules):
        already_covered = any(
            u.evidence is not None
            and u.evidence.verified
            and _spans_overlap(hit.start, hit.end, u.evidence.start, u.evidence.end)
            for u in unclear
        )
        if not already_covered:
            unclear.append(
                Finding(
                    id="",
                    status="unclear",
                    title=rule.title,
                    description=rule.clarification_needed,
                    category=rule.category,
                    category_label=CATEGORY_LABELS[rule.category],
                    priority=priority_for_category(rule.category),
                    evidence=EvidenceSpan(
                        quote=hit.phrase,
                        start=hit.start,
                        end=hit.end,
                        verified=True,
                    ),
                    reason=hit.reason,
                    downgraded=False,
                )
            )

    # Assign sequential IDs
    for idx, finding in enumerate(confirmed, start=1):
        finding.id = f"C{idx}"
    for idx, finding in enumerate(unclear, start=1):
        finding.id = f"U{idx}"

    if downgraded_count > 0:
        warnings.append(
            f"{downgraded_count} item(s) were downgraded from Confirmed to Unclear "
            "because their quotes could not be verified or relied on vague wording."
        )
    if dropped_unclear_count > 0:
        warnings.append(
            f"{dropped_unclear_count} unverified AI item(s) were dropped because their "
            "quotes did not match the original text."
        )

    total_quotes = len(confirmed) + len(unclear)
    verified_quotes = sum(
        1
        for f in (confirmed + unclear)
        if f.evidence is not None and f.evidence.verified
    )

    stats = EvidenceStats(
        total_quotes=total_quotes,
        verified_quotes=verified_quotes,
        downgraded_count=downgraded_count,
    )

    return confirmed, unclear, vague_hits, stats, warnings