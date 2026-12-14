import re

from app.analyzer import normalize_request_text
from app.clarify import DATE_SIGNATURE_PATTERN, extract_capability_polarities
from app.evidence import (
    HEDGING_PATTERN,
    INJECTION_DIRECTIVE_PATTERN,
    NEGATION_PHRASE_PATTERN,
    NEGATION_WORDS,
    SPECIFIC_CAPABILITY_CONCEPTS,
    STOPWORDS,
    _tokenize,
    _tokens_match,
    verify_quote,
)
from app.schemas import (
    CATEGORY_LABELS,
    DecisionCategory,
    DetectedScopeChange,
    ScopeBaselineItem,
    ScopeCompareResponse,
    ScopeEvidenceSpan,
    ScopeUnchangedMatch,
)
from app.vague_terms import detect_vague_terms

REMOVAL_PATTERN = re.compile(
    r"\b(remove|drop|cut|delete|eliminate|scrap|omit|cancel|take\s+out|"
    r"get\s+rid\s+of|no\s+longer\s+(?:need|want|include)|do\s+not\s+include|"
    r"don't\s+include|skip)\b",
    flags=re.IGNORECASE,
)

REMOVE_TARGET_REQUIRED_PATTERN = re.compile(
    r"\b(remove|drop|delete|eliminate|scrap|omit|cancel|take\s+out|get\s+rid\s+of)\b",
    flags=re.IGNORECASE,
)

EXPLICIT_CHANGE_PATTERN = re.compile(
    r"\b(change|changed|update|updated|modify|modified|move|moved|push|pushed|"
    r"extend|extended|delay|delayed|reschedule|rescheduled|switch|switched|"
    r"replace|replaced|instead\s+of|increase|increased|reduce|reduced|lower|lowered|"
    r"raise|raised|expand|expanded|make\s+it)\b",
    flags=re.IGNORECASE,
)

KEEP_REPEAT_PATTERN = re.compile(
    r"\b(keep|still\s+(?:want|need|include|no|not)|"
    r"still\s+(?:don't|do\s+not|doesn't|does\s+not|won't|will\s+not)\s+(?:want|need|include)|"
    r"same\s+as|confirming|remains?)\b",
    flags=re.IGNORECASE,
)

EXPLORATORY_QUESTION_PATTERN = re.compile(
    r"^\s*(?:should\s+we|do\s+we\s+need|what\s+do\s+you\s+think|how\s+about|"
    r"would\s+it\s+be\s+(?:better|good|helpful)|is\s+it\s+possible|what\s+if|"
    r"do\s+you\s+think\s+we\s+should)\b",
    flags=re.IGNORECASE,
)

POLITE_REQUEST_PREFIX_PATTERN = re.compile(
    r"^(?:hi|hello|hey|actually|also|by the way|btw|please|kindly|we'd like to|"
    r"we would like to|i'd like to|i would like to|can we(?: also)?|"
    r"could we(?: also)?|would you(?: also)?|let's(?: also)?|"
    r"we(?:\s+also)?\s+(?:want|need)\s+to|we\s+(?:also\s+)?(?:want|need)|"
    r"i\s+(?:also\s+)?(?:want|need)\s+(?:to\s+)?|"
    r"please\s+(?:add|include|remove|drop|change|update|move|switch|replace)|"
    r"(?:add|include|remove|drop|delete|change|update|move|switch|replace)\s+(?:the\s+|a\s+|an\s+)?)\s*",
    flags=re.IGNORECASE,
)

BUDGET_AMOUNT_PATTERN = re.compile(
    r"(\$\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|eur|gbp|inr|rs|dollars|euros)\b)",
    flags=re.IGNORECASE,
)

PAGE_COUNT_PATTERN = re.compile(
    r"\b(\d+)\s*-?\s*(?:page|pages|screen|screens)\b",
    flags=re.IGNORECASE,
)

NAMED_PAGES = {
    "home",
    "homepage",
    "about",
    "services",
    "pricing",
    "contact",
    "menu",
    "faq",
    "blog",
    "portfolio",
    "testimonials",
    "gallery",
    "login",
    "signup",
    "dashboard",
    "profile",
    "settings",
    "checkout",
    "cart",
    "catalog",
    "booking",
}

CLAUSE_ACTION_STARTERS = re.compile(
    r"^(?:add|include|remove|drop|delete|change|update|modify|move|push|delay|"
    r"reschedule|switch|replace|keep|use|make|increase|reduce|lower|raise|extend|"
    r"expand|no\b|not\b|don't|do\s+not|without\b|maybe\b|should\s+we\b|"
    r"could\s+we\b|can\s+we\b|we\s+still\b|we\s+also\b)",
    flags=re.IGNORECASE,
)

SCOPE_STOPWORDS = STOPWORDS | {
    "also",
    "add",
    "added",
    "include",
    "including",
    "want",
    "wanted",
    "needed",
    "required",
    "like",
    "please",
    "could",
    "would",
    "still",
    "keep",
    "make",
    "anymore",
    "either",
    "page",
    "pages",
    "screen",
    "screens",
    "integration",
    "integrate",
    "feature",
    "system",
    "module",
    "option",
    "section",
    "thing",
    "something",
    "later",
}


def _split_sentence_spans(raw_text: str) -> list[tuple[int, int]]:
    """Split raw text on sentence terminators and newlines while preserving exact spans."""
    spans: list[tuple[int, int]] = []
    start = 0
    for match in re.finditer(r"(?:[.!?]+(?=\s|$)|\n+)", raw_text):
        end = match.start()
        if end > start and raw_text[start:end].strip():
            spans.append((start, end))
        start = match.end()
    if start < len(raw_text) and raw_text[start:].strip():
        spans.append((start, len(raw_text)))
    return spans


def _trim_span(raw_text: str, start: int, end: int) -> tuple[str, int, int] | None:
    while start < end and raw_text[start] in " \t\r\n,;:-":
        start += 1
    while end > start and raw_text[end - 1] in " \t\r\n,;:.!?-":
        end -= 1
    if end <= start:
        return None
    return raw_text[start:end], start, end


def _split_clause_spans(raw_text: str) -> list[tuple[str, int, int]]:
    """
    Split `raw_text` into meaningful clauses with exact offsets.
    Splits on `;`, `but`/`however`, comma-action boundaries, and `and` when
    separating distinct actions, polarities, or capabilities.
    """
    clauses: list[tuple[str, int, int]] = []

    for s_start, s_end in _split_sentence_spans(raw_text):
        strong_breaks: list[tuple[int, int]] = []
        cursor = s_start
        segment = raw_text[s_start:s_end]
        for m in re.finditer(
            r"(?:;\s*|,\s*(?:but|however|also)\s+|\s+\b(?:but|however)\b\s+|,\s+(?=(?:add|include|remove|drop|delete|change|update|modify|move|push|delay|reschedule|switch|replace|keep|increase|reduce|lower|raise|extend|expand|maybe)\b))",
            segment,
            flags=re.IGNORECASE,
        ):
            b_start = s_start + m.start()
            b_end = s_start + m.end()
            if b_start > cursor:
                strong_breaks.append((cursor, b_start))
            cursor = b_end
        if cursor < s_end:
            strong_breaks.append((cursor, s_end))

        for sub_start, sub_end in strong_breaks:
            sub_text = raw_text[sub_start:sub_end]
            and_splits: list[tuple[int, int]] = []
            prev = sub_start
            for m in re.finditer(r",?\s+\band\b\s+", sub_text, flags=re.IGNORECASE):
                left_slice = raw_text[prev : sub_start + m.start()]
                right_slice = raw_text[sub_start + m.end() : sub_end]
                left_tokens = set(_tokenize(left_slice))
                right_tokens = set(_tokenize(right_slice))

                left_concepts = {
                    idx
                    for idx, grp in enumerate(SPECIFIC_CAPABILITY_CONCEPTS)
                    if left_tokens & grp
                }
                right_concepts = {
                    idx
                    for idx, grp in enumerate(SPECIFIC_CAPABILITY_CONCEPTS)
                    if right_tokens & grp
                }
                starts_with_action = bool(
                    CLAUSE_ACTION_STARTERS.match(right_slice.strip())
                )
                has_distinct_capabilities = bool(
                    left_concepts and right_concepts and left_concepts != right_concepts
                )
                has_budget_or_date_split = bool(
                    (
                        DATE_SIGNATURE_PATTERN.search(right_slice)
                        or BUDGET_AMOUNT_PATTERN.search(right_slice)
                    )
                    and not (
                        DATE_SIGNATURE_PATTERN.search(left_slice)
                        and BUDGET_AMOUNT_PATTERN.search(left_slice)
                    )
                )

                if (
                    starts_with_action
                    or has_distinct_capabilities
                    or has_budget_or_date_split
                ):
                    and_splits.append((prev, sub_start + m.start()))
                    prev = sub_start + m.end()

            and_splits.append((prev, sub_end))
            for c_start, c_end in and_splits:
                trimmed = _trim_span(raw_text, c_start, c_end)
                if trimmed and len(trimmed[0]) >= 3:
                    clauses.append(trimmed)

    return clauses


def _infer_category(clause_text: str) -> DecisionCategory:
    lowered = clause_text.lower()
    tokens = set(_tokenize(clause_text))

    if DATE_SIGNATURE_PATTERN.search(clause_text) or any(
        k in lowered for k in ("deadline", "launch", "go live", "timeline", "delivery date")
    ):
        return "deadline"
    if BUDGET_AMOUNT_PATTERN.search(clause_text) or any(
        k in lowered
        for k in (
            "budget",
            "gdpr",
            "hipaa",
            "soc2",
            "no online payment",
            "no payment",
            "without payment",
            "no login",
            "ios only",
            "android only",
        )
    ):
        return "constraints"
    if PAGE_COUNT_PATTERN.search(clause_text) or (tokens & NAMED_PAGES) or any(
        k in lowered for k in ("page", "pages", "screen", "screens")
    ):
        return "pages"
    if any(k in lowered for k in ("copy", "images", "photos", "videos", "media assets")):
        return "content"
    if any(
        k in lowered
        for k in ("dark mode", "color", "colour", "branding", "logo", "style", "theme")
    ):
        return "design_direction"
    if any(
        k in lowered
        for k in ("hosting", "maintain", "maintenance", "we will send", "client will")
    ):
        return "responsibilities"
    if any(
        k in lowered for k in ("qa", "acceptance", "cross-browser", "mobile and desktop")
    ):
        return "definition_of_done"
    if any(k in lowered for k in ("mobile app", "web app", "website", "e-commerce")):
        return "project_type"
    return "features"


def _build_clause_title(clause_text: str) -> str:
    cleaned = clause_text.strip()
    for _ in range(3):
        updated = POLITE_REQUEST_PREFIX_PATTERN.sub("", cleaned).strip()
        if updated == cleaned:
            break
        cleaned = updated
    cleaned = re.sub(r"^(?:an?|the)\s+", "", cleaned, flags=re.IGNORECASE).strip()
    if not cleaned:
        cleaned = clause_text.strip()
    if len(cleaned) > 100:
        cleaned = cleaned[:97].rstrip() + "..."
    return cleaned[0].upper() + cleaned[1:] if len(cleaned) > 1 else cleaned.upper()


def _meaningful_tokens(text: str) -> set[str]:
    return {
        tok
        for tok in _tokenize(text)
        if len(tok) >= 3 and tok not in SCOPE_STOPWORDS
    }


def _scope_tokens_match(tok: str, target_tokens: set[str]) -> bool:
    if _tokens_match(tok, target_tokens):
        return True
    if tok == "homepage" and "home" in target_tokens:
        return True
    if tok == "home" and "homepage" in target_tokens:
        return True
    return False


def _named_pages_in_text(text: str) -> set[str]:
    pages = set(_tokenize(text)) & NAMED_PAGES
    if "homepage" in pages:
        pages.add("home")
    return pages


def _baseline_overlap_score(
    clause_tokens: set[str], baseline: ScopeBaselineItem
) -> int:
    base_tokens = _meaningful_tokens(f"{baseline.title} {baseline.quote or ''}")
    if not clause_tokens or not base_tokens:
        return 0
    matches = sum(1 for tok in clause_tokens if _scope_tokens_match(tok, base_tokens))
    for concept_group in SPECIFIC_CAPABILITY_CONCEPTS:
        if (clause_tokens & concept_group) and (base_tokens & concept_group):
            matches += 2
    return matches


def _matched_baseline_items(
    clause_text: str,
    clause_cat: DecisionCategory,
    baseline_items: list[ScopeBaselineItem],
) -> list[tuple[ScopeBaselineItem, int]]:
    clause_tokens = _meaningful_tokens(clause_text)
    clause_named_pages = _named_pages_in_text(clause_text)
    matches: list[tuple[ScopeBaselineItem, int]] = []

    for item in baseline_items:
        base_text = f"{item.title} {item.quote or ''}"
        base_tokens = _meaningful_tokens(base_text)
        score = _baseline_overlap_score(clause_tokens, item)

        if item.category == clause_cat and clause_cat in ("deadline", "pages", "constraints"):
            if clause_cat == "deadline" and (
                DATE_SIGNATURE_PATTERN.search(clause_text)
                or "deadline" in clause_text.lower()
                or "launch" in clause_text.lower()
            ):
                score = max(score, 2)
            elif clause_cat == "pages":
                base_named_pages = _named_pages_in_text(base_text)
                if clause_named_pages & base_named_pages:
                    score = max(score, 2)
            elif (
                clause_cat == "constraints"
                and BUDGET_AMOUNT_PATTERN.search(clause_text)
                and BUDGET_AMOUNT_PATTERN.search(item.title)
            ):
                score = max(score, 2)

        is_single_token_full_match = len(base_tokens) == 1 and score >= 1
        if score >= 2 or is_single_token_full_match:
            matches.append((item, score))

    matches.sort(key=lambda pair: pair[1], reverse=True)
    return matches


def _best_matching_baseline(
    clause_text: str,
    clause_cat: DecisionCategory,
    baseline_items: list[ScopeBaselineItem],
) -> tuple[ScopeBaselineItem | None, int]:
    clause_tokens = _meaningful_tokens(clause_text)
    clause_named_pages = _named_pages_in_text(clause_text)
    best_item: ScopeBaselineItem | None = None
    best_score = 0

    for item in baseline_items:
        base_text = f"{item.title} {item.quote or ''}"
        score = _baseline_overlap_score(clause_tokens, item)
        if item.category == clause_cat and clause_cat in ("deadline", "pages", "constraints"):
            if clause_cat == "deadline" and (
                DATE_SIGNATURE_PATTERN.search(clause_text)
                or "deadline" in clause_text.lower()
                or "launch" in clause_text.lower()
            ):
                score = max(score, 2)
            elif clause_cat == "pages":
                base_named_pages = _named_pages_in_text(base_text)
                if clause_named_pages & base_named_pages:
                    score = max(score, 2)
            elif (
                clause_cat == "constraints"
                and BUDGET_AMOUNT_PATTERN.search(clause_text)
                and BUDGET_AMOUNT_PATTERN.search(item.title)
            ):
                score = max(score, 2)
        if score > best_score:
            best_score = score
            best_item = item

    return best_item, best_score


def _select_distinct_removal_targets(
    clause_text: str,
    matched_pairs: list[tuple[ScopeBaselineItem, int]],
    best_base: ScopeBaselineItem | None,
    match_score: int,
) -> list[ScopeBaselineItem]:
    """
    Return distinct baseline targets explicitly referenced in a removal clause without
    duplicating two baseline items that match the exact same clause token (e.g. C2 & Q1).
    """
    if not matched_pairs:
        return [best_base] if best_base is not None and match_score >= 1 else []

    clause_tokens = _meaningful_tokens(clause_text)
    remaining_tokens = set(clause_tokens)
    selected: list[ScopeBaselineItem] = []

    for item, _score in matched_pairs:
        base_tokens = _meaningful_tokens(f"{item.title} {item.quote or ''}")
        newly_covered = {
            tok for tok in remaining_tokens if _scope_tokens_match(tok, base_tokens)
        }
        if not newly_covered:
            continue
        selected.append(item)
        remaining_tokens -= newly_covered

    if not selected and best_base is not None and match_score >= 1:
        selected.append(best_base)
    return selected


def compare_message_against_scope(
    baseline_items: list[ScopeBaselineItem],
    new_message: str,
) -> ScopeCompareResponse:
    """
    Deterministically compare a new client message against established baseline scope items.
    Every detected change includes a verbatim quote and exact character offsets in `new_message`.
    Requirements absent from `new_message` are never marked as removed.
    """
    normalized_message = normalize_request_text(new_message)
    clauses = _split_clause_spans(new_message)
    if not clauses and new_message.strip():
        clauses = [(new_message.strip(), 0, len(new_message))]

    changes: list[DetectedScopeChange] = []
    unchanged_matches: list[ScopeUnchangedMatch] = []
    warnings: list[str] = []

    for clause_text, raw_start, raw_end in clauses:
        span = verify_quote(new_message, clause_text)
        if span is None:
            evidence_span = ScopeEvidenceSpan(
                quote=new_message[raw_start:raw_end],
                start=raw_start,
                end=raw_end,
                verified=True,
            )
        else:
            evidence_span = ScopeEvidenceSpan(
                quote=span.quote,
                start=span.start,
                end=span.end,
                verified=True,
            )

        clause_cat = _infer_category(clause_text)
        cat_label = CATEGORY_LABELS[clause_cat]
        best_base, match_score = _best_matching_baseline(
            clause_text, clause_cat, baseline_items
        )
        matched_pairs = _matched_baseline_items(clause_text, clause_cat, baseline_items)
        if best_base is None and matched_pairs:
            best_base, match_score = matched_pairs[0]

        # 1. Block prompt injection directives
        if INJECTION_DIRECTIVE_PATTERN.search(clause_text):
            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="needs_review",
                    title="Instruction-like text flagged for review",
                    description="Client message contains directive-style phrasing and cannot be confirmed automatically.",
                    category=clause_cat,
                    category_label=cat_label,
                    evidence=evidence_span,
                    related_baseline_id=None,
                    related_baseline_title=None,
                    reason="Contains prompt-directive wording; requires manual human review.",
                    needs_human_review=True,
                    can_accept_as_confirmed=False,
                )
            )
            continue

        # 2. Exploratory questions or tentative/vague suggestions -> needs_review (cannot be Confirmed)
        vague_hits, _ = detect_vague_terms(clause_text)
        has_hedging = bool(HEDGING_PATTERN.search(clause_text))
        is_exploratory_q = bool(EXPLORATORY_QUESTION_PATTERN.search(clause_text))
        meaningful_clause_tokens = _meaningful_tokens(clause_text)
        vague_tokens = {tok for hit in vague_hits for tok in _tokenize(hit.phrase)}
        non_vague_meaningful = meaningful_clause_tokens - vague_tokens

        if is_exploratory_q or has_hedging or (vague_hits and len(non_vague_meaningful) <= 1):
            if is_exploratory_q:
                reason = "Client asked an exploratory question rather than giving a confirmed instruction."
            elif has_hedging:
                reason = "Wording is tentative or hedged (e.g., 'maybe', 'possibly', 'if possible') and cannot be treated as confirmed."
            else:
                vague_list = ", ".join(f'"{h.phrase}"' for h in vague_hits)
                reason = f"Relies on vague wording ({vague_list}) without concrete specifics."

            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="needs_review",
                    title=_build_clause_title(clause_text),
                    description=f'Uncertain or tentative phrasing in new message: "{evidence_span.quote}".',
                    category=clause_cat,
                    category_label=cat_label,
                    evidence=evidence_span,
                    related_baseline_id=best_base.id if best_base and match_score >= 2 else None,
                    related_baseline_title=best_base.title if best_base and match_score >= 2 else None,
                    reason=reason,
                    needs_human_review=True,
                    can_accept_as_confirmed=False,
                )
            )
            continue

        # 3. Capability & baseline polarity check (Conflict vs Repeat)
        has_explicit_removal = bool(REMOVAL_PATTERN.search(clause_text))
        has_explicit_change_verb = bool(EXPLICIT_CHANGE_PATTERN.search(clause_text))
        has_keep_verb = bool(KEEP_REPEAT_PATTERN.search(clause_text))

        clause_pol = extract_capability_polarities(clause_text)
        clause_is_neg = bool(NEGATION_PHRASE_PATTERN.search(clause_text))
        same_polarity_bases = [
            item
            for item, _score in matched_pairs
            if bool(
                NEGATION_PHRASE_PATTERN.search(
                    f"{item.title} {item.quote or ''}"
                )
            )
            == clause_is_neg
        ]

        conflict_target: ScopeBaselineItem | None = None
        conflict_cap: str | None = None
        repeat_target: ScopeBaselineItem | None = None

        for base_item in baseline_items:
            base_pol = extract_capability_polarities(
                f"{base_item.title} {base_item.quote or ''}"
            )
            for cap_label, c_affirmed in clause_pol.items():
                if cap_label.startswith("__internal_conflict__:"):
                    continue
                if cap_label in base_pol:
                    if base_pol[cap_label] == c_affirmed:
                        repeat_target = base_item

        if not has_explicit_removal:
            for base_item in baseline_items:
                base_pol = extract_capability_polarities(
                    f"{base_item.title} {base_item.quote or ''}"
                )
                for cap_label, c_affirmed in clause_pol.items():
                    if cap_label.startswith("__internal_conflict__:"):
                        continue
                    if cap_label in base_pol and base_pol[cap_label] != c_affirmed:
                        matched_same_cap = any(
                            extract_capability_polarities(
                                f"{sp.title} {sp.quote or ''}"
                            ).get(cap_label)
                            == c_affirmed
                            for sp in same_polarity_bases
                        )
                        if matched_same_cap and (has_explicit_change_verb or has_keep_verb):
                            continue
                        conflict_target = base_item
                        conflict_cap = cap_label
                        break
                if conflict_target:
                    break

        if conflict_target is not None:
            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="conflict",
                    title=_build_clause_title(clause_text),
                    description=f'New message conflicts with existing confirmed scope "{conflict_target.title}".',
                    category=clause_cat,
                    category_label=cat_label,
                    evidence=evidence_span,
                    related_baseline_id=conflict_target.id,
                    related_baseline_title=conflict_target.title,
                    reason=(
                        f'Contradicts existing confirmed requirement "{conflict_target.title}" '
                        f"regarding {conflict_cap}."
                    ),
                    needs_human_review=True,
                    can_accept_as_confirmed=True,
                )
            )
            continue

        if not has_explicit_removal and not (
            same_polarity_bases and (has_explicit_change_verb or has_keep_verb)
        ):
            clause_tokens_all = set(_tokenize(clause_text))
            for base_item in baseline_items:
                base_neg = bool(
                    NEGATION_PHRASE_PATTERN.search(
                        f"{base_item.title} {base_item.quote or ''}"
                    )
                )
                if base_neg == clause_is_neg:
                    continue
                base_tokens_all = set(
                    _tokenize(f"{base_item.title} {base_item.quote or ''}")
                )
                for grp in SPECIFIC_CAPABILITY_CONCEPTS:
                    shared = (clause_tokens_all & grp) & (base_tokens_all & grp)
                    if shared:
                        conflict_target = base_item
                        conflict_cap = ", ".join(sorted(shared))
                        break
                if conflict_target:
                    break

        if conflict_target is not None:
            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="conflict",
                    title=_build_clause_title(clause_text),
                    description=f'New message conflicts with existing confirmed scope "{conflict_target.title}".',
                    category=clause_cat,
                    category_label=cat_label,
                    evidence=evidence_span,
                    related_baseline_id=conflict_target.id,
                    related_baseline_title=conflict_target.title,
                    reason=(
                        f'Contradicts existing confirmed requirement "{conflict_target.title}" '
                        f"({conflict_cap})."
                    ),
                    needs_human_review=True,
                    can_accept_as_confirmed=True,
                )
            )
            continue

        # General opposite-polarity check for strongly matched baseline items (e.g. named pages)
        if not has_explicit_removal and not same_polarity_bases and matched_pairs:
            opp_base, _opp_score = matched_pairs[0]
            opp_base_neg = bool(
                NEGATION_PHRASE_PATTERN.search(
                    f"{opp_base.title} {opp_base.quote or ''}"
                )
            )
            if opp_base_neg != clause_is_neg:
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="conflict",
                        title=_build_clause_title(clause_text),
                        description=f'New message conflicts with existing confirmed scope "{opp_base.title}".',
                        category=clause_cat,
                        category_label=cat_label,
                        evidence=evidence_span,
                        related_baseline_id=opp_base.id,
                        related_baseline_title=opp_base.title,
                        reason=f'Negates or contradicts existing confirmed requirement "{opp_base.title}".',
                        needs_human_review=True,
                        can_accept_as_confirmed=True,
                    )
                )
                continue

        # 4. Explicit removal check (NEVER infer removal from absence)
        if has_explicit_removal:
            removal_targets = _select_distinct_removal_targets(
                clause_text, matched_pairs, best_base, match_score
            )
            if removal_targets:
                for target in removal_targets:
                    base_was_negated = bool(
                        NEGATION_PHRASE_PATTERN.search(
                            f"{target.title} {target.quote or ''}"
                        )
                    )
                    if base_was_negated and clause_is_neg:
                        unchanged_matches.append(
                            ScopeUnchangedMatch(
                                quote=evidence_span.quote,
                                related_baseline_id=target.id,
                                related_baseline_title=target.title,
                                note="Reaffirms an existing exclusion already in confirmed scope.",
                            )
                        )
                        continue

                    changes.append(
                        DetectedScopeChange(
                            id="",
                            change_type="potential_removal",
                            title=f"Remove: {target.title}",
                            description=f'Client explicitly asked to remove or drop "{target.title}".',
                            category=target.category,
                            category_label=target.category_label,
                            evidence=evidence_span,
                            related_baseline_id=target.id,
                            related_baseline_title=target.title,
                            reason=f'Explicit removal phrasing matched existing confirmed item "{target.title}".',
                            needs_human_review=True,
                            can_accept_as_confirmed=True,
                        )
                    )
                continue

            if REMOVE_TARGET_REQUIRED_PATTERN.search(clause_text):
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="needs_review",
                        title=_build_clause_title(clause_text),
                        description=f'Removal phrasing "{evidence_span.quote}" did not match any confirmed baseline requirement.',
                        category=clause_cat,
                        category_label=cat_label,
                        evidence=evidence_span,
                        related_baseline_id=None,
                        related_baseline_title=None,
                        reason="Client asked to remove an item not found in your confirmed baseline scope; review before modifying the brief.",
                        needs_human_review=True,
                        can_accept_as_confirmed=False,
                    )
                )
                continue

            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="added",
                    title=_build_clause_title(clause_text),
                    description="Client added an explicit exclusion/constraint not previously in scope.",
                    category="constraints",
                    category_label=CATEGORY_LABELS["constraints"],
                    evidence=evidence_span,
                    related_baseline_id=None,
                    related_baseline_title=None,
                    reason="New negative constraint not present in existing confirmed scope.",
                    needs_human_review=True,
                    can_accept_as_confirmed=True,
                )
            )
            continue

        # 5. Deadline or budget changes / conflicts
        if clause_cat == "deadline":
            new_dates = [
                m.group(0).lower().strip()
                for m in DATE_SIGNATURE_PATTERN.finditer(clause_text)
            ]
            base_deadlines = [b for b in baseline_items if b.category == "deadline"]
            if base_deadlines and new_dates:
                base_dl = base_deadlines[0]
                base_dates = [
                    m.group(0).lower().strip()
                    for m in DATE_SIGNATURE_PATTERN.finditer(
                        f"{base_dl.title} {base_dl.quote or ''}"
                    )
                ]
                if base_dates and set(new_dates) == set(base_dates):
                    unchanged_matches.append(
                        ScopeUnchangedMatch(
                            quote=evidence_span.quote,
                            related_baseline_id=base_dl.id,
                            related_baseline_title=base_dl.title,
                            note="Matches existing confirmed launch date.",
                        )
                    )
                    continue
                if base_dates and set(new_dates) != set(base_dates):
                    is_explicit_change = has_explicit_change_verb
                    changes.append(
                        DetectedScopeChange(
                            id="",
                            change_type="changed" if is_explicit_change else "conflict",
                            title=_build_clause_title(clause_text),
                            description=f'Proposed deadline ({", ".join(new_dates)}) differs from confirmed "{base_dl.title}".',
                            category="deadline",
                            category_label=CATEGORY_LABELS["deadline"],
                            evidence=evidence_span,
                            related_baseline_id=base_dl.id,
                            related_baseline_title=base_dl.title,
                            reason=(
                                f'Modifies existing confirmed deadline "{base_dl.title}" to {", ".join(new_dates)}.'
                                if is_explicit_change
                                else f'States a different deadline ({", ".join(new_dates)}) than confirmed "{base_dl.title}".'
                            ),
                            needs_human_review=True,
                            can_accept_as_confirmed=True,
                        )
                    )
                    continue

        if clause_cat == "constraints":
            new_budgets = [
                m.group(0).lower().strip()
                for m in BUDGET_AMOUNT_PATTERN.finditer(clause_text)
            ]
            base_budgets = [
                b
                for b in baseline_items
                if b.category == "constraints" and BUDGET_AMOUNT_PATTERN.search(b.title)
            ]
            if base_budgets and new_budgets:
                base_b = base_budgets[0]
                base_nums = re.findall(r"\d[\d,]*", base_b.title.replace(",", ""))
                new_nums = re.findall(
                    r"\d[\d,]*", " ".join(new_budgets).replace(",", "")
                )
                if base_nums and new_nums and base_nums == new_nums:
                    unchanged_matches.append(
                        ScopeUnchangedMatch(
                            quote=evidence_span.quote,
                            related_baseline_id=base_b.id,
                            related_baseline_title=base_b.title,
                            note="Matches existing confirmed budget constraint.",
                        )
                    )
                    continue
                is_explicit_change = has_explicit_change_verb
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="changed" if is_explicit_change else "conflict",
                        title=_build_clause_title(clause_text),
                        description=f'Budget value differs from existing confirmed "{base_b.title}".',
                        category="constraints",
                        category_label=CATEGORY_LABELS["constraints"],
                        evidence=evidence_span,
                        related_baseline_id=base_b.id,
                        related_baseline_title=base_b.title,
                        reason=(
                            f'Updates existing budget constraint "{base_b.title}".'
                            if is_explicit_change
                            else f'Conflicts with existing budget constraint "{base_b.title}".'
                        ),
                        needs_human_review=True,
                        can_accept_as_confirmed=True,
                    )
                )
                continue

        # 6. Check existing baseline match (Unchanged vs Changed vs Added)
        if same_polarity_bases and not has_explicit_change_verb:
            combined_base_tokens: set[str] = set()
            combined_base_pages: set[str] = set()
            for b_item in same_polarity_bases:
                b_text = f"{b_item.title} {b_item.quote or ''}"
                combined_base_tokens |= _meaningful_tokens(b_text)
                combined_base_pages |= _named_pages_in_text(b_text)

            uncovered_tokens = [
                tok
                for tok in meaningful_clause_tokens
                if not _scope_tokens_match(tok, combined_base_tokens)
                and tok not in NEGATION_WORDS
                and not EXPLICIT_CHANGE_PATTERN.fullmatch(tok)
                and not KEEP_REPEAT_PATTERN.fullmatch(tok)
            ]

            new_named_pages = _named_pages_in_text(clause_text) - combined_base_pages
            if clause_cat == "pages" and new_named_pages:
                primary_base = same_polarity_bases[0]
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="added",
                        title=_build_clause_title(clause_text),
                        description=f"Adds page(s) ({', '.join(sorted(new_named_pages))}) not in existing scope.",
                        category="pages",
                        category_label=CATEGORY_LABELS["pages"],
                        evidence=evidence_span,
                        related_baseline_id=primary_base.id,
                        related_baseline_title=primary_base.title,
                        reason=f"Introduces page(s) not listed in '{primary_base.title}'.",
                        needs_human_review=True,
                        can_accept_as_confirmed=True,
                    )
                )
                continue

            if len(uncovered_tokens) == 0:
                existing_ids = {m.related_baseline_id for m in unchanged_matches}
                for b_item in same_polarity_bases:
                    if b_item.id not in existing_ids:
                        unchanged_matches.append(
                            ScopeUnchangedMatch(
                                quote=evidence_span.quote,
                                related_baseline_id=b_item.id,
                                related_baseline_title=b_item.title,
                                note=f'Matches existing confirmed requirement "{b_item.title}".',
                            )
                        )
                        existing_ids.add(b_item.id)
                continue

        if same_polarity_bases or (best_base is not None and match_score >= 2):
            target_base = same_polarity_bases[0] if same_polarity_bases else best_base
            assert target_base is not None
            base_meaningful = _meaningful_tokens(
                f"{target_base.title} {target_base.quote or ''}"
            )
            new_only_tokens = [
                tok
                for tok in meaningful_clause_tokens
                if not _scope_tokens_match(tok, base_meaningful)
                and tok not in NEGATION_WORDS
                and not EXPLICIT_CHANGE_PATTERN.fullmatch(tok)
                and not KEEP_REPEAT_PATTERN.fullmatch(tok)
            ]

            new_named_pages = _named_pages_in_text(clause_text) - _named_pages_in_text(
                f"{target_base.title} {target_base.quote or ''}"
            )
            if clause_cat == "pages" and new_named_pages and not has_explicit_change_verb:
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="added",
                        title=_build_clause_title(clause_text),
                        description=f"Adds page(s) ({', '.join(sorted(new_named_pages))}) not in existing scope.",
                        category="pages",
                        category_label=CATEGORY_LABELS["pages"],
                        evidence=evidence_span,
                        related_baseline_id=target_base.id,
                        related_baseline_title=target_base.title,
                        reason=f"Introduces page(s) not listed in '{target_base.title}'.",
                        needs_human_review=True,
                        can_accept_as_confirmed=True,
                    )
                )
                continue

            if not has_explicit_change_verb and (
                len(new_only_tokens) == 0
                or (has_keep_verb and len(new_only_tokens) == 0)
            ):
                unchanged_matches.append(
                    ScopeUnchangedMatch(
                        quote=evidence_span.quote,
                        related_baseline_id=target_base.id,
                        related_baseline_title=target_base.title,
                        note=f'Matches existing confirmed requirement "{target_base.title}".',
                    )
                )
                continue

            if has_explicit_change_verb or new_only_tokens:
                changes.append(
                    DetectedScopeChange(
                        id="",
                        change_type="changed",
                        title=_build_clause_title(clause_text),
                        description=f'Modifies or updates existing confirmed requirement "{target_base.title}".',
                        category=target_base.category,
                        category_label=target_base.category_label,
                        evidence=evidence_span,
                        related_baseline_id=target_base.id,
                        related_baseline_title=target_base.title,
                        reason=f'Updates existing requirement "{target_base.title}" with modified details.',
                        needs_human_review=True,
                        can_accept_as_confirmed=True,
                    )
                )
                continue

        if repeat_target is not None and not has_explicit_change_verb:
            unchanged_matches.append(
                ScopeUnchangedMatch(
                    quote=evidence_span.quote,
                    related_baseline_id=repeat_target.id,
                    related_baseline_title=repeat_target.title,
                    note=f'Reaffirms existing requirement "{repeat_target.title}".',
                )
            )
            continue

        # 7. Unclear / generic statement with no concrete actionable terms -> needs_review
        if len(meaningful_clause_tokens) == 0:
            changes.append(
                DetectedScopeChange(
                    id="",
                    change_type="needs_review",
                    title=_build_clause_title(clause_text),
                    description="Statement does not specify a concrete actionable requirement.",
                    category=clause_cat,
                    category_label=cat_label,
                    evidence=evidence_span,
                    related_baseline_id=None,
                    related_baseline_title=None,
                    reason="Could not establish a concrete requirement from this phrasing; needs human review.",
                    needs_human_review=True,
                    can_accept_as_confirmed=False,
                )
            )
            continue

        # 8. Genuinely new requirement
        changes.append(
            DetectedScopeChange(
                id="",
                change_type="added",
                title=_build_clause_title(clause_text),
                description=f'New requirement proposed in client follow-up: "{evidence_span.quote}".',
                category=clause_cat,
                category_label=cat_label,
                evidence=evidence_span,
                related_baseline_id=None,
                related_baseline_title=None,
                reason="Introduces a requirement not present in the existing confirmed baseline scope.",
                needs_human_review=True,
                can_accept_as_confirmed=True,
            )
        )

    for idx, ch in enumerate(changes, start=1):
        ch.id = f"SC{idx}"

    if not changes and unchanged_matches:
        summary = (
            f"No scope changes detected. {len(unchanged_matches)} statement(s) match "
            "your existing confirmed scope."
        )
    elif not changes:
        summary = "No new scope additions, changes, conflicts, or removals were detected."
        warnings.append(
            "No actionable scope changes were detected in this message. Review the text manually if context is implicit."
        )
    else:
        counts = {
            "added": sum(1 for c in changes if c.change_type == "added"),
            "changed": sum(1 for c in changes if c.change_type == "changed"),
            "conflict": sum(1 for c in changes if c.change_type == "conflict"),
            "potential_removal": sum(
                1 for c in changes if c.change_type == "potential_removal"
            ),
            "needs_review": sum(1 for c in changes if c.change_type == "needs_review"),
        }
        parts = [
            f"{count} {label}"
            for label, count in [
                ("added", counts["added"]),
                ("changed", counts["changed"]),
                ("conflict(s)", counts["conflict"]),
                ("potential removal(s)", counts["potential_removal"]),
                ("needing review", counts["needs_review"]),
            ]
            if count > 0
        ]
        summary = (
            f"Detected {len(changes)} item(s) against {len(baseline_items)} confirmed "
            f"baseline item(s): {', '.join(parts)}."
        )

    return ScopeCompareResponse(
        new_message=new_message,
        normalized_message=normalized_message,
        baseline_count=len(baseline_items),
        changes=changes,
        unchanged_matches=unchanged_matches,
        summary=summary,
        warnings=warnings,
    )