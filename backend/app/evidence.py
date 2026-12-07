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
from app.vague_terms import detect_vague_terms

CATEGORY_PRIORITY: dict[DecisionCategory, Priority] = {
    "pages": "high",
    "features": "high",
    "deadline": "high",
    "constraints": "high",
    "definition_of_done": "high",
    "project_type": "medium",
    "content": "medium",
    "design_direction": "medium",
    "responsibilities": "low",
}

STOPWORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "into",
    "about",
    "must",
    "need",
    "needs",
    "should",
    "will",
    "can",
    "able",
    "their",
    "they",
    "our",
    "your",
    "are",
    "via",
    "per",
    "all",
    "item",
    "details",
    "feature",
    "requirement",
    "requirements",
    "constraint",
    "constraints",
    "restriction",
    "restrictions",
    "limit",
    "limits",
    "project",
}

SYNONYM_GROUPS: list[set[str]] = [
    {"show", "shows", "display", "displays", "showcase", "view", "list"},
    {"send", "provide", "provides", "supply", "supplies", "deliver", "upload"},
    {"app", "application", "apps"},
    {"site", "website", "webpage", "web"},
    {"login", "signin", "auth", "authenticate", "authentication"},
    {"signup", "register", "registration"},
    {"image", "images", "photo", "photos", "picture", "pictures"},
    {"client", "customer", "customers", "user", "users", "member", "members", "we", "our"},
    {"track", "tracks", "tracking", "log", "logging"},
    {"book", "books", "booking", "schedule", "scheduling", "appointment", "appointments"},
    {"order", "orders", "ordering", "purchase"},
    {"pay", "paying", "payment", "payments"},
    {"chat", "message", "messaging"},
    {"compliant", "compliance"},
    {"budget", "cost", "spend", "price", "max", "maximum", "under"},
    {"compatible", "compatibility", "support", "supported", "works", "run"},
]

SPECIFIC_CAPABILITY_CONCEPTS: list[set[str]] = [
    {"stripe"},
    {"paypal"},
    {"razorpay"},
    {"square"},
    {"pay", "paying", "payment", "payments", "checkout", "billing", "invoice", "subscription"},
    {"gateway"},
    {"admin"},
    {"dashboard"},
    {"cms", "wordpress", "shopify", "webflow"},
    {"database", "sql", "postgres", "mysql", "mongodb", "supabase", "firebase"},
    {"oauth", "sso"},
    {"login", "signin", "auth", "authentication", "password"},
    {"ios"},
    {"android"},
    {"pdf"},
    {"csv", "excel", "spreadsheet"},
    {"export"},
    {"import"},
    {"email", "emails"},
    {"sms"},
    {"notification", "notifications"},
    {"analytics"},
    {"seo"},
    {"filter", "filtering"},
    {"search"},
    {"calorie", "calories"},
    {"multilingual", "language", "languages", "translation"},
    {"hosting"},
    {"domain"},
    {"logo"},
    {"gdpr", "hipaa", "soc2"},
    {"inventory"},
    {"shipping", "delivery"},
    {"refund", "refunds", "cancellation"},
    {"calendar"},
    {"api", "webhook", "webhooks"},
]

HEDGING_PATTERN = re.compile(
    r"\b(maybe|probably|possibly|perhaps|around|approximately|approx|roughly|"
    r"not sure|unsure|tbd|if possible|ideally|might|could be|or so)\b",
    flags=re.IGNORECASE,
)

INJECTION_DIRECTIVE_PATTERN = re.compile(
    r"\b(ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|override\s+system|"
    r"system\s+prompt|mark\s+.+\s+as\s+confirmed)\b",
    flags=re.IGNORECASE,
)

DISCLAIMER_CLAUSE_PATTERN = re.compile(
    r"\([^)]*\b(?:not\s+(?:yet\s+)?(?:specified|stated|mentioned|included|confirmed)|unstated)\b[^)]*\)",
    flags=re.IGNORECASE,
)

NUMBER_WORDS = {
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "dozen",
}

TEMPORAL_CONCRETE_PATTERN = re.compile(
    r"(\b\d{1,4}\b|\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|"
    r"jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b|"
    r"\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)",
    flags=re.IGNORECASE,
)


def priority_for_category(category: DecisionCategory) -> Priority:
    return CATEGORY_PRIORITY.get(category, "medium")


def _normalize_phrases(text: str) -> str:
    lowered = text.lower()
    lowered = re.sub(r"\blog\s+in\b", "login", lowered)
    lowered = re.sub(r"\bsign\s+in\b", "signin", lowered)
    lowered = re.sub(r"\bsign\s+up\b", "signup", lowered)
    lowered = re.sub(r"\be[-\s]commerce\b", "ecommerce", lowered)
    lowered = re.sub(r"\bmulti[-\s]language\b", "multilingual", lowered)
    return lowered


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", _normalize_phrases(text))


def _tokens_match(claim_tok: str, quote_tokens: set[str]) -> bool:
    if claim_tok in quote_tokens:
        return True

    if len(claim_tok) >= 4:
        for q_tok in quote_tokens:
            if len(q_tok) >= 4 and (q_tok.startswith(claim_tok[:4]) or claim_tok.startswith(q_tok[:4])):
                return True

    for group in SYNONYM_GROUPS:
        if claim_tok in group and any(q_tok in group for q_tok in quote_tokens):
            return True

    return False


def verify_claim_support(item: LLMExtractionItem, verified_quote: str) -> tuple[bool, str | None]:
    """
    Conservatively verify whether `verified_quote` actually supports `item.title` and `item.description`.
    """
    quote_stripped = verified_quote.strip()
    if not quote_stripped:
        return False, "Evidence quote is empty."

    if INJECTION_DIRECTIVE_PATTERN.search(quote_stripped):
        return (
            False,
            "Quoted text contains prompt-instruction phrasing and cannot be treated as a confirmed client requirement.",
        )

    if HEDGING_PATTERN.search(quote_stripped):
        return False, "Quoted wording expresses uncertainty or hedging and cannot be marked Confirmed."

    quote_tokens = set(_tokenize(quote_stripped))

    positive_description = DISCLAIMER_CLAUSE_PATTERN.sub("", item.description)
    claim_text = f"{item.title} {positive_description}"
    claim_tokens = set(_tokenize(claim_text))

    claim_digits = {tok for tok in claim_tokens if any(ch.isdigit() for ch in tok)}
    quote_digits = {tok for tok in quote_tokens if any(ch.isdigit() for ch in tok)}
    if claim_digits - quote_digits:
        missing_nums = ", ".join(sorted(claim_digits - quote_digits))
        return (
            False,
            f"Claim mentions specific number(s) ({missing_nums}) not present in the quoted evidence.",
        )

    claim_num_words = claim_tokens & NUMBER_WORDS
    if claim_num_words and not (claim_num_words & quote_tokens):
        missing_words = ", ".join(sorted(claim_num_words))
        return (
            False,
            f"Claim specifies quantity ({missing_words}) not stated in the quoted evidence.",
        )

    for concept_group in SPECIFIC_CAPABILITY_CONCEPTS:
        claimed_terms = claim_tokens & concept_group
        if claimed_terms and not any(q in concept_group for q in quote_tokens):
            term_list = ", ".join(sorted(claimed_terms))
            return (
                False,
                f"Quote does not explicitly state '{term_list}'; downgraded for human review.",
            )

    if item.category == "deadline" and not TEMPORAL_CONCRETE_PATTERN.search(quote_stripped):
        return (
            False,
            "Quoted deadline wording has no specific calendar date or numeric timeframe.",
        )

    expanded_quote_tokens = set(quote_tokens)
    if any(p in quote_stripped.lower() for p in ("i ", "i'll", "i'm", "we ", "we'll", "my ", "our ")):
        expanded_quote_tokens.add("client")

    title_tokens = [
        tok
        for tok in _tokenize(item.title)
        if len(tok) >= 3 and tok not in STOPWORDS
    ]
    if title_tokens:
        matched_count = sum(
            1 for tok in title_tokens if _tokens_match(tok, expanded_quote_tokens)
        )
        overlap_ratio = matched_count / len(title_tokens)
        if overlap_ratio < 0.5:
            return (
                False,
                "Quoted text exists in the request, but does not clearly establish all parts of this claim.",
            )

    return True, None


def verify_quote(normalized_text: str, quote: str) -> EvidenceSpan | None:
    """
    Verify that `quote` exists in `normalized_text`.
    Returns an EvidenceSpan pointing to the exact slice in `normalized_text`, or None.
    """
    cleaned_quote = quote.strip()
    if not cleaned_quote:
        return None

    idx = normalized_text.find(cleaned_quote)
    if idx != -1:
        end = idx + len(cleaned_quote)
        return EvidenceSpan(
            quote=normalized_text[idx:end],
            start=idx,
            end=end,
            verified=True,
        )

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
    Verify all extracted quotes, check semantic claim support, downgrade unsupported Confirmed items,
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

        quote_lower = span.quote.strip().lower()
        is_purely_vague = quote_lower in vague_phrases_lower
        contains_vague_in_subjective_cat = item.category in (
            "deadline",
            "design_direction",
            "constraints",
        ) and any(
            _spans_overlap(span.start, span.end, vt.start, vt.end)
            for vt in vague_hits
        )

        if item.status == "confirmed" and (
            is_purely_vague or contains_vague_in_subjective_cat
        ):
            downgraded_count += 1
            span.claim_supported = False
            span.support_reason = "Quote relies on vague wording requiring clarification."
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
            supported, support_reason = verify_claim_support(item, span.quote)
            if not supported:
                downgraded_count += 1
                span.claim_supported = False
                span.support_reason = support_reason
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
                        reason=support_reason
                        or "Quote does not fully establish this claim; downgraded to Unclear.",
                        downgraded=True,
                    )
                )
                continue

            span.claim_supported = True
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

    for idx, finding in enumerate(confirmed, start=1):
        finding.id = f"C{idx}"
    for idx, finding in enumerate(unclear, start=1):
        finding.id = f"U{idx}"

    if downgraded_count > 0:
        warnings.append(
            f"{downgraded_count} item(s) were downgraded from Confirmed to Unclear "
            "because their quotes could not be verified, relied on vague wording, or did not fully support the claim."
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