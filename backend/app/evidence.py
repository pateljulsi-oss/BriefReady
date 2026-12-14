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

# Harmless editorial framing words allowed in paraphrased descriptions
DESCRIPTION_FRAMING_WORDS = {
    "client",
    "clients",
    "customer",
    "customers",
    "user",
    "users",
    "member",
    "members",
    "business",
    "company",
    "site",
    "website",
    "web",
    "app",
    "application",
    "system",
    "tool",
    "want",
    "wants",
    "wanted",
    "requested",
    "request",
    "stated",
    "states",
    "says",
    "said",
    "mentioned",
    "asked",
    "build",
    "built",
    "create",
    "created",
    "allow",
    "allows",
    "allowed",
    "enable",
    "enables",
    "enabled",
    "explicitly",
    "clearly",
    "excluded",
    "exclude",
    "excludes",
    "specified",
    "specifies",
    "lists",
    "includes",
    "including",
    "contains",
    "target",
    "targets",
    "also",
    "let",
    "lets",
    "have",
    "has",
}

SYNONYM_GROUPS: list[set[str]] = [
    {"show", "shows", "display", "displays", "showcase", "view", "list", "lists"},
    {"send", "provide", "provides", "supply", "supplies", "deliver", "upload"},
    {"app", "application", "apps"},
    {"site", "website", "webpage", "web"},
    {"login", "signin", "auth", "authenticate", "authentication"},
    {"signup", "register", "registration"},
    {"image", "images", "photo", "photos", "picture", "pictures"},
    {"site", "website", "webpage", "web"},
    {"home", "homepage"},
    {
        "client",
        "customer",
        "customers",
        "user",
        "users",
        "member",
        "members",
        "we",
        "our",
    },
    {"track", "tracks", "tracking", "log", "logging"},
    {
        "book",
        "books",
        "booking",
        "schedule",
        "scheduling",
        "appointment",
        "appointments",
    },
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
    {"pay", "paying", "payment", "payments", "checkout", "billing", "invoice"},
    {"subscription", "subscriptions", "recurring", "autorenew"},
    {
        "book",
        "books",
        "booking",
        "appointment",
        "appointments",
        "reservation",
        "reservations",
    },
    {"order", "orders", "ordering", "cart"},
    {"gateway"},
    {"admin"},
    {"dashboard"},
    {"portal"},
    {"portfolio"},
    {"cms", "wordpress", "shopify", "webflow", "woocommerce"},
    {
        "hubspot",
        "salesforce",
        "mailchimp",
        "zapier",
        "twilio",
        "sendgrid",
        "slack",
        "zoom",
    },
    {"crm", "erp"},
    {
        "database",
        "sql",
        "postgres",
        "mysql",
        "mongodb",
        "supabase",
        "firebase",
    },
    {"oauth", "sso", "2fa", "mfa"},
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
    {"secure", "security", "encrypted", "encryption", "ssl", "tls", "https", "firewall"},
    {"scalable", "scalability", "autoscaling", "loadbalanced"},
    {"accessible", "accessibility", "wcag", "ada", "screenreader"},
    {
        "performance",
        "optimization",
        "optimize",
        "optimized",
        "caching",
        "cache",
        "cdn",
        "latency",
    },
    {"animation", "animations", "animated", "parallax", "transitions"},
    {"inventory"},
    {"shipping", "delivery"},
    {"refund", "refunds", "cancellation"},
    {"calendar"},
    {"api", "webhook", "webhooks"},
]

EXPLICIT_TIMING_BENCHMARK_PATTERN = re.compile(
    r"\b(?:load\s+(?:time|under)|under\s+\d+(?:\.\d+)?\s*(?:ms|s|sec|seconds?)|"
    r"\d+(?:\.\d+)?\s*(?:ms|milliseconds?|seconds?)\s*(?:load|response|latency)?)\b",
    flags=re.IGNORECASE,
)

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

NEGATION_WORDS = {
    "no",
    "not",
    "never",
    "without",
    "exclude",
    "excludes",
    "excluding",
    "excluded",
    "skip",
    "cannot",
}

NEGATION_PHRASE_PATTERN = re.compile(
    r"\b(no|not|never|without|don't|do not|does not|doesn't|cannot|can't|"
    r"won't|will not|exclude|excluding|excluded|skip|prohibit|prohibited)\b",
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
    lowered = re.sub(r"\bauto[-\s]renew\b", "autorenew", lowered)
    lowered = re.sub(r"\bscreen[-\s]reader\b", "screenreader", lowered)
    lowered = re.sub(r"\bload[-\s]balanc(?:ed|ing)\b", "loadbalanced", lowered)
    lowered = re.sub(r"\bdo\s+not\b|\bdon't\b|\bdoes\s+not\b|\bdoesn't\b", "not", lowered)
    lowered = re.sub(r"\bcan't\b", "cannot", lowered)
    return lowered


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", _normalize_phrases(text))


def _light_stem(token: str) -> str:
    if len(token) > 5 and token.endswith("ing"):
        return token[:-3]
    if len(token) > 4 and token.endswith("ed"):
        return token[:-2]
    if len(token) > 4 and token.endswith(("ches", "shes", "sses", "xes", "zes")):
        return token[:-2]
    if len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
        return token[:-1]
    return token


def _tokens_match(claim_tok: str, quote_tokens: set[str]) -> bool:
    if claim_tok in quote_tokens:
        return True
    claim_stem = _light_stem(claim_tok)
    for q_tok in quote_tokens:
        if claim_stem == _light_stem(q_tok):
            return True
        if (
            len(claim_tok) >= 5
            and len(q_tok) >= 5
            and (q_tok.startswith(claim_tok[:5]) or claim_tok.startswith(q_tok[:5]))
        ):
            return True
    for group in SYNONYM_GROUPS:
        if claim_tok in group and any(q_tok in group for q_tok in quote_tokens):
            return True
    return False


def _has_negated_capability_mismatch(quote_stripped: str, claim_text: str) -> bool:
    if NEGATION_PHRASE_PATTERN.search(claim_text):
        return False
    q_tokens = _tokenize(quote_stripped)
    claim_meaningful = {
        tok
        for tok in _tokenize(claim_text)
        if len(tok) >= 3 and tok not in STOPWORDS
    }
    for idx, tok in enumerate(q_tokens):
        if tok in NEGATION_WORDS:
            window = q_tokens[idx + 1 : idx + 5]
            if any(_tokens_match(w, claim_meaningful) for w in window if len(w) >= 3):
                return True
    return False


def _has_title_description_contradiction(
    title: str, positive_description: str
) -> bool:
    """Detect when a finding's title and description express opposite polarity on shared terms."""
    if not positive_description.strip():
        return False
    title_neg = bool(NEGATION_PHRASE_PATTERN.search(title))
    desc_neg = bool(NEGATION_PHRASE_PATTERN.search(positive_description))
    if title_neg == desc_neg:
        return False

    title_meaningful = {
        tok
        for tok in _tokenize(title)
        if len(tok) >= 3 and tok not in STOPWORDS and tok not in NEGATION_WORDS
    }
    desc_meaningful = {
        tok
        for tok in _tokenize(positive_description)
        if len(tok) >= 3 and tok not in STOPWORDS and tok not in NEGATION_WORDS
    }
    return any(_tokens_match(tok, desc_meaningful) for tok in title_meaningful)


def verify_claim_support(
    item: LLMExtractionItem, verified_quote: str
) -> tuple[bool, str | None]:
    """
    Conservatively verify whether `verified_quote` actually supports `item.title`
    and `item.description` without introducing unsupported details or contradictions.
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
        return (
            False,
            "Quoted wording expresses uncertainty or hedging and cannot be marked Confirmed.",
        )

    quote_tokens = set(_tokenize(quote_stripped))

    positive_description = DISCLAIMER_CLAUSE_PATTERN.sub("", item.description)
    claim_text = f"{item.title} {positive_description}"
    claim_tokens = set(_tokenize(claim_text))

    if _has_title_description_contradiction(item.title, positive_description):
        return (
            False,
            "Finding title and description contain contradictory requirement statements; downgraded for human review.",
        )

    if _has_negated_capability_mismatch(quote_stripped, claim_text):
        return (
            False,
            "Quoted wording states an exclusion/negation ('no'/'not'/'without') and cannot confirm a positive requirement.",
        )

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

    has_explicit_timing_benchmark = bool(
        EXPLICIT_TIMING_BENCHMARK_PATTERN.search(quote_stripped)
    )
    for concept_group in SPECIFIC_CAPABILITY_CONCEPTS:
        claimed_terms = claim_tokens & concept_group
        if claimed_terms and not any(q in concept_group for q in quote_tokens):
            if claimed_terms == {"performance"} and has_explicit_timing_benchmark:
                continue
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
    if any(
        p in quote_stripped.lower()
        for p in ("i ", "i'll", "i'm", "we ", "we'll", "my ", "our ")
    ):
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

    # Description-level grounding check: reject descriptions that add multiple
    # substantive details not established by the quoted evidence.
    desc_tokens_raw = [
        tok
        for tok in _tokenize(positive_description)
        if len(tok) >= 3
        and tok not in STOPWORDS
        and tok not in DESCRIPTION_FRAMING_WORDS
        and tok not in NEGATION_WORDS
    ]
    unique_desc_tokens = list(dict.fromkeys(desc_tokens_raw))
    if unique_desc_tokens:
        unmatched_desc = [
            tok
            for tok in unique_desc_tokens
            if not _tokens_match(tok, expanded_quote_tokens)
        ]
        unmatched_ratio = len(unmatched_desc) / len(unique_desc_tokens)
        if len(unmatched_desc) >= 3 or (
            len(unmatched_desc) >= 2 and unmatched_ratio > 0.5
        ):
            detail_preview = ", ".join(unmatched_desc[:5])
            return (
                False,
                f"Description introduces unverified detail(s) ({detail_preview}) not established by the quoted evidence.",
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


def _flag_internal_contradictions(
    confirmed: list[Finding],
) -> tuple[list[Finding], list[Finding], int]:
    """
    Detect contradictory Confirmed findings (conflicting deadlines or positive vs. negative
    claims about the same capability) and downgrade both conflicting findings to Unclear.
    """
    contradictory_indices: set[int] = set()
    reasons: dict[int, str] = {}

    deadline_indices = [i for i, f in enumerate(confirmed) if f.category == "deadline"]
    if len(deadline_indices) >= 2:
        temporal_sigs = {
            i: tuple(
                sorted(
                    set(
                        m.lower()
                        for m in TEMPORAL_CONCRETE_PATTERN.findall(
                            confirmed[i].evidence.quote
                            if confirmed[i].evidence
                            else confirmed[i].title
                        )
                    )
                )
            )
            for i in deadline_indices
        }
        unique_sigs = {sig for sig in temporal_sigs.values() if sig}
        if len(unique_sigs) > 1:
            for i in deadline_indices:
                contradictory_indices.add(i)
                reasons[i] = (
                    "Conflicting deadline dates detected in the request; please confirm the exact target date."
                )

    for i in range(len(confirmed)):
        for j in range(i + 1, len(confirmed)):
            fi, fj = confirmed[i], confirmed[j]
            ti_neg = bool(
                NEGATION_PHRASE_PATTERN.search(f"{fi.title} {fi.description}")
            )
            tj_neg = bool(
                NEGATION_PHRASE_PATTERN.search(f"{fj.title} {fj.description}")
            )
            if ti_neg == tj_neg:
                continue
            tokens_i = set(_tokenize(fi.title))
            tokens_j = set(_tokenize(fj.title))
            for concept_group in SPECIFIC_CAPABILITY_CONCEPTS:
                if (tokens_i & concept_group) and (tokens_j & concept_group):
                    contradictory_indices.add(i)
                    contradictory_indices.add(j)
                    msg = (
                        "Conflicting positive and negative statements detected for the same capability; "
                        "downgraded for clarification."
                    )
                    reasons[i] = msg
                    reasons[j] = msg

    if not contradictory_indices:
        return confirmed, [], 0

    kept: list[Finding] = []
    demoted: list[Finding] = []
    for idx, finding in enumerate(confirmed):
        if idx in contradictory_indices:
            if finding.evidence is not None:
                finding.evidence.claim_supported = False
                finding.evidence.support_reason = reasons[idx]
            finding.status = "unclear"
            finding.downgraded = True
            finding.reason = reasons[idx]
            demoted.append(finding)
        else:
            kept.append(finding)

    return kept, demoted, len(demoted)


def verify_and_build_findings(
    normalized_text: str,
    raw_items: list[LLMExtractionItem],
) -> tuple[list[Finding], list[Finding], list, EvidenceStats, list[str]]:
    """
    Verify all extracted quotes, check semantic claim support & polarity, catch contradictions,
    downgrade unsupported Confirmed items, drop unverified Unclear items, and merge vague-term rules.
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

    confirmed, contradiction_demoted, contradiction_count = (
        _flag_internal_contradictions(confirmed)
    )
    if contradiction_count > 0:
        unclear.extend(contradiction_demoted)
        downgraded_count += contradiction_count
        warnings.append(
            f"{contradiction_count} item(s) were flagged as contradictory and moved to Unclear for clarification."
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

    if downgraded_count > contradiction_count:
        warnings.append(
            f"{downgraded_count - contradiction_count} item(s) were downgraded from Confirmed to Unclear "
            "because their quotes could not be verified, relied on vague wording, or did not fully support the claim."
        )
    if dropped_unclear_count > 0:
        warnings.append(
            f"{dropped_unclear_count} unverified AI item(s) were dropped because their "
            "quotes did not match the original text."
        )

    total_quotes = len(confirmed) + len(unclear)
    verified_quotes = sum(
        1 for f in (confirmed + unclear) if f.evidence is not None and f.evidence.verified
    )

    stats = EvidenceStats(
        total_quotes=total_quotes,
        verified_quotes=verified_quotes,
        downgraded_count=downgraded_count,
    )
    return confirmed, unclear, vague_hits, stats, warnings