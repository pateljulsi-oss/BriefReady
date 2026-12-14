from datetime import datetime
import re

from app.schemas import ClarifyEvaluateRequest, ClarifyEvaluateResponse

UNDECIDED_PATTERN = re.compile(
    r"\b(haven't decided|have not decided|not decided|undecided|not sure|unsure|"
    r"don't know|do not know|dont know|no idea|tbd|to be confirmed|to be determined|"
    r"pending|ask later|check with|will let you know|not yet|still thinking|"
    r"need to check|we'll see|we will see|not finalized|unsettled)\b",
    flags=re.IGNORECASE,
)

VAGUE_OR_TENTATIVE_PATTERN = re.compile(
    r"\b(asap|soon|quickly|modern|simple|clean|user-friendly|user friendly|"
    r"professional|intuitive|fast|easy|scalable|seamless|maybe|probably|possibly|"
    r"perhaps|around|approximately|roughly|a few|several|some|eventually|flexible|"
    r"whatever works|up to you|anything works|looks good)\b",
    flags=re.IGNORECASE,
)

GENERIC_NON_ANSWER_PATTERN = re.compile(
    r"^(ok|okay|sure|thanks|thank you|noted|got it|cool|fine|alright|yes|yeah|yep|"
    r"no|nope|hi|hello|test|asdf|none|n/a|\?+|!+|\.+|-+)$",
    flags=re.IGNORECASE,
)

TEMPORAL_CONCRETE_PATTERN = re.compile(
    r"(\b\d{1,4}\b|\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|"
    r"jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|"
    r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|q[1-4]\s*20\d{2})\b)",
    flags=re.IGNORECASE,
)

DELIVERY_DATE_PATTERN = re.compile(
    r"(\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|"
    r"aug|august|sep|sept|september|oct|october|nov|november|dec|december|"
    r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
    r"today|tomorrow|week|weeks|days|20\d{2})\b|\b\d{1,2}[/-]\d{1,2}\b)",
    flags=re.IGNORECASE,
)

DATE_SIGNATURE_PATTERN = re.compile(
    r"\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|"
    r"aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}(?:,?\s*\d{4})?|"
    r"\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b",
    flags=re.IGNORECASE,
)

MONTH_INDEX: dict[str, int] = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

YEAR_FIRST_DATE_PATTERN = re.compile(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b")
MDY_NAMED_DATE_PATTERN = re.compile(
    r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    r"\s+(\d{1,2})(?:st|nd|rd|th)?(?:(?:\s*,\s*|\s+)(\d{4}))?\b",
    flags=re.IGNORECASE,
)
DMY_NAMED_DATE_PATTERN = re.compile(
    r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?"
    r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    r"(?:(?:\s*,\s*|\s+)(\d{4}))?\b",
    flags=re.IGNORECASE,
)
SLASH_NUMERIC_DATE_PATTERN = re.compile(r"\b(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?\b")

NEGATION_PATTERN = re.compile(
    r"\b(no|not|never|without|don't|do not|does not|doesn't|should not|shouldn't|"
    r"cannot|can't|won't|will not|exclude|excluding|excluded|free|unpaid)\b",
    flags=re.IGNORECASE,
)

CLAUSE_SPLIT_PATTERN = re.compile(
    r"[,.;]+|\b(?:but|however|whereas|while|except)\b",
    flags=re.IGNORECASE,
)

CAPABILITY_POLARITY_FAMILIES: list[tuple[str, re.Pattern[str]]] = [
    (
        "recurring billing",
        re.compile(r"\b(recurring(?:\s+(?:billing|payments?|subscriptions?))?|subscriptions?|auto-?renew)\b", re.I),
    ),
    (
        "online payment",
        re.compile(r"\b(online\s+payments?|payments?|pay\s+online|stripe|paypal|razorpay|square|checkout|credit\s+cards?)\b", re.I),
    ),
    (
        "user login/accounts",
        re.compile(r"\b(login|log\s+in|sign\s+in|signup|sign\s+up|authentication|sso|oauth|user\s+accounts?)\b", re.I),
    ),
    (
        "admin access/dashboard",
        re.compile(r"\b(admin\s+(?:dashboard|panel|access|portal)|cms)\b", re.I),
    ),
    (
        "delivery/shipping",
        re.compile(r"\b(delivery|shipping|pickup\s+only)\b", re.I),
    ),
]

NAMED_PAGE_PATTERN = re.compile(
    r"\b(home|about|services?|pricing|contact|menu|faq|blog|portfolio|login|"
    r"signup|dashboard|profile|settings|checkout|cart|catalog|booking|landing)\b",
    flags=re.IGNORECASE,
)


def is_real_calendar_date(year: int, month: int, day: int) -> bool:
    if not (1900 <= year <= 2100):
        return False
    try:
        datetime(year, month, day)
        return True
    except ValueError:
        return False


def find_invalid_calendar_date(text: str) -> str | None:
    for m in YEAR_FIRST_DATE_PATTERN.finditer(text):
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if not is_real_calendar_date(y, mo, d):
            return f'"{m.group(0)}" is not a valid calendar date.'

    for m in MDY_NAMED_DATE_PATTERN.finditer(text):
        mo = MONTH_INDEX.get(m.group(1).lower())
        d = int(m.group(2))
        y = int(m.group(3)) if m.group(3) else 2024
        if not mo or not is_real_calendar_date(y, mo, d):
            return f'"{m.group(0)}" is not a valid calendar date.'

    for m in DMY_NAMED_DATE_PATTERN.finditer(text):
        d = int(m.group(1))
        mo = MONTH_INDEX.get(m.group(2).lower())
        y = int(m.group(3)) if m.group(3) else 2024
        if not mo or not is_real_calendar_date(y, mo, d):
            return f'"{m.group(0)}" is not a valid calendar date.'

    without_year_first = YEAR_FIRST_DATE_PATTERN.sub(" ", text)
    for m in SLASH_NUMERIC_DATE_PATTERN.finditer(without_year_first):
        a, b = int(m.group(1)), int(m.group(2))
        y_raw = m.group(3)
        if y_raw:
            y = 2000 + int(y_raw) if len(y_raw) == 2 else int(y_raw)
        else:
            y = 2024
        if not (is_real_calendar_date(y, a, b) or is_real_calendar_date(y, b, a)):
            return f'"{m.group(0)}" is not a valid calendar date.'

    return None


def extract_capability_polarities(text: str) -> dict[str, bool]:
    """
    Evaluate each capability's polarity (True = affirmed, False = negated) within its
    own local clause so negation on one item never taints unrelated items in the same answer.
    """
    polarities: dict[str, bool] = {}
    clauses = [c.strip() for c in CLAUSE_SPLIT_PATTERN.split(text) if c.strip()]

    for clause in clauses:
        # Further split on "and" only when negation appears inside the clause
        sub_clauses = (
            [s.strip() for s in re.split(r"\band\b", clause, flags=re.IGNORECASE) if s.strip()]
            if NEGATION_PATTERN.search(clause)
            else [clause]
        )

        for sub in sub_clauses:
            matched_in_sub: list[tuple[str, re.Match[str]]] = []
            for cap_label, cap_pattern in CAPABILITY_POLARITY_FAMILIES:
                match = cap_pattern.search(sub)
                if match:
                    matched_in_sub.append((cap_label, match))

            if not matched_in_sub:
                continue

            if len(matched_in_sub) == 1:
                cap_label, _ = matched_in_sub[0]
                is_negated = bool(NEGATION_PATTERN.search(sub))
                if cap_label in polarities and polarities[cap_label] != (not is_negated):
                    # Conflicting polarity for the same capability inside one response
                    polarities[f"__internal_conflict__:{cap_label}"] = False
                polarities[cap_label] = not is_negated
            else:
                # Multiple capabilities inside one sub-clause: inspect local window around each match
                for cap_label, match in matched_in_sub:
                    window_start = max(0, match.start() - 28)
                    window_end = min(len(sub), match.end() + 20)
                    local_window = sub[window_start:window_end]
                    is_negated = bool(NEGATION_PATTERN.search(local_window))
                    polarities[cap_label] = not is_negated

    return polarities


def _check_contradictions(
    req: ClarifyEvaluateRequest, trimmed_answer: str
) -> list[str]:
    """Detect conflicts between the new answer and confirmed items/answers or internal counts."""
    conflicts: list[str] = []
    answer_lower = trimmed_answer.lower()

    prior_entries: list[str] = list(req.confirmed_items)
    for q_id, prev_ans in req.confirmed_answers.items():
        if q_id != req.question_id and prev_ans.strip():
            prior_entries.append(prev_ans)

    # 1. Clause-level capability polarity conflicts (internal + against prior confirmed scope)
    ans_polarities = extract_capability_polarities(trimmed_answer)
    for key in list(ans_polarities.keys()):
        if key.startswith("__internal_conflict__:"):
            cap_name = key.split(":", 1)[1]
            conflicts.append(
                f"Answer both affirms and excludes {cap_name} in the same reply."
            )

    for cap_label, ans_affirmed in ans_polarities.items():
        if cap_label.startswith("__internal_conflict__:"):
            continue
        for prior in prior_entries:
            prior_polarities = extract_capability_polarities(prior)
            if cap_label in prior_polarities and prior_polarities[cap_label] != ans_affirmed:
                conflicts.append(
                    f'Conflicts with already-confirmed "{prior}" regarding {cap_label}.'
                )

    # 2. Deadline date conflict against earlier confirmed dates or internal double dates
    ans_dates = [m.group(0).lower().strip() for m in DATE_SIGNATURE_PATTERN.finditer(trimmed_answer)]
    if len(set(ans_dates)) > 1:
        conflicts.append(
            f"Answer mentions multiple conflicting dates ({', '.join(ans_dates)})."
        )
    if req.category == "deadline" and ans_dates:
        for prior in prior_entries:
            prior_dates = [m.group(0).lower().strip() for m in DATE_SIGNATURE_PATTERN.finditer(prior)]
            if prior_dates and set(ans_dates) != set(prior_dates):
                conflicts.append(
                    f'Deadline "{trimmed_answer}" conflicts with earlier confirmed "{prior}".'
                )

    # 3. Page count vs. named page list mismatch
    if req.category == "pages":
        count_match = re.search(r"\b(\d+)\s+(?:pages?|screens?)\b", answer_lower)
        named_pages = list(dict.fromkeys(m.group(0).lower() for m in NAMED_PAGE_PATTERN.finditer(answer_lower)))
        if count_match and named_pages:
            stated_count = int(count_match.group(1))
            if stated_count != len(named_pages) and len(named_pages) >= 2:
                conflicts.append(
                    f"Answer says {stated_count} page(s) but lists {len(named_pages)} ({', '.join(named_pages)})."
                )

        ans_page_count = re.search(r"\b(\d+)\s*-?\s*(?:pages?|screens?)\b", answer_lower)
        if ans_page_count:
            for prior in prior_entries:
                prior_page_count = re.search(r"\b(\d+)\s*-?\s*(?:pages?|screens?)\b", prior.lower())
                if prior_page_count and prior_page_count.group(1) != ans_page_count.group(1):
                    conflicts.append(
                        f'Page count ({ans_page_count.group(1)}) conflicts with earlier "{prior}".'
                    )

    return list(dict.fromkeys(conflicts))


def _check_incomplete_multipart(
    req: ClarifyEvaluateRequest, trimmed_answer: str
) -> tuple[list[str], str | None]:
    """Check if a compound question (or follow-up target parts) was only partially answered."""
    q_text = req.parent_question or req.question
    q_lower = q_text.lower()
    combined_answer = (
        f"{req.parent_answer} {trimmed_answer}".strip()
        if req.parent_answer
        else trimmed_answer
    )
    a_lower = combined_answer.lower()
    missing_parts: list[str] = []

    if req.category == "content":
        asks_who_copy = (
            any(k in q_lower for k in ("who will write", "who writes", "who will provide", "copy"))
            or "who writes the text copy" in req.target_missing_parts
        )
        asks_photos = any(k in q_lower for k in ("photo", "image", "media", "how many"))
        asks_format = "format" in q_lower or "file formats" in req.target_missing_parts
        asks_when = (
            any(k in q_lower for k in ("by when", "exact date", "when will", "what date"))
            or "delivery date" in req.target_missing_parts
        )

        mentions_copy_in_answer = bool(
            re.search(r"\b(copy|text|write|writing|written|content|descriptions|copywriter)\b", a_lower)
        )
        if asks_who_copy and not mentions_copy_in_answer:
            missing_parts.append("who writes/provides the content copy")
        if asks_photos and asks_format and not re.search(
            r"\b(jpg|jpeg|png|svg|webp|mp4|pdf|raw|high-?res|format)\b", a_lower
        ):
            missing_parts.append("file formats")
        if asks_when and not DELIVERY_DATE_PATTERN.search(combined_answer) and "ready" not in a_lower:
            missing_parts.append("delivery date")

        asked_count = sum([asks_who_copy, asks_photos or asks_format, asks_when])
        if (asked_count >= 2 or req.target_missing_parts) and missing_parts:
            return (
                missing_parts,
                f"Thanks for that detail. Please also confirm {' and '.join(missing_parts)}.",
            )

    if req.category == "pages":
        only_count = bool(re.fullmatch(r"(?:around\s+)?\d+\s*(?:pages?|screens?)?", trimmed_answer.lower()))
        has_list_clue = "," in trimmed_answer or bool(NAMED_PAGE_PATTERN.search(trimmed_answer))
        if only_count and not has_list_clue:
            return (
                ["specific page or screen names"],
                f'You noted "{trimmed_answer}"—please list the specific page or screen names (e.g., Home, Services, Pricing, Contact).',
            )

    if req.category == "features" and "payment" in q_lower:
        mentions_yes_payment = bool(
            re.search(r"\b(yes|upfront|pay online|online payment|paid|charge)\b", trimmed_answer.lower())
        )
        ans_pol = extract_capability_polarities(trimmed_answer)
        mentions_no_payment = ans_pol.get("online payment") is False
        mentions_provider_or_method = bool(
            re.search(
                r"\b(stripe|paypal|razorpay|square|upi|card|credit card|debit|bank transfer|invoice|cash)\b",
                trimmed_answer.lower(),
            )
        )
        if mentions_yes_payment and not mentions_no_payment and not mentions_provider_or_method:
            return (
                ["payment provider or accepted payment methods"],
                "Got it—payment is required. Which payment provider or methods should be supported (e.g., Stripe, PayPal, cards, invoice)?",
            )

    return [], None


def evaluate_clarification_answer(
    req: ClarifyEvaluateRequest,
) -> ClarifyEvaluateResponse:
    """
    Authoritative clarification answer evaluation for undecided phrasing, vague wording,
    invalid calendar dates, incomplete multi-part answers (including follow-ups),
    and clause-level contradictions.
    """
    trimmed = req.answer.strip()

    if not trimmed:
        return ClarifyEvaluateResponse(
            status="awaiting_answer",
            can_confirm=False,
            reason="Enter the client's response before saving or confirming.",
        )

    if UNDECIDED_PATTERN.search(trimmed):
        return ClarifyEvaluateResponse(
            status="answer_received_unresolved",
            can_confirm=False,
            is_incomplete=True,
            reason=(
                'This response indicates the decision is still unsettled. Save it as an '
                'unresolved note—it will remain "To be confirmed" in the brief.'
            ),
            follow_up_question=(
                f'Follow-up on {req.question_id}: By what date will the client settle this decision so work is not blocked?'
            ),
        )

    if bool(GENERIC_NON_ANSWER_PATTERN.match(trimmed)) or len(trimmed) < 2:
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            reason="This reply is too generic or brief to confirm a requirement.",
            follow_up_question=f"Could you provide the specific details for: {req.question}",
        )

    if VAGUE_OR_TENTATIVE_PATTERN.search(trimmed):
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            reason=(
                'This response uses tentative or vague wording (e.g. "ASAP", "maybe", "modern", "a few"). '
                "Clarify concrete specifics before confirming."
            ),
            follow_up_question=(
                "Please replace tentative wording with concrete numbers, dates, or specific examples."
            ),
        )

    invalid_date_reason = find_invalid_calendar_date(trimmed)
    if invalid_date_reason:
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            reason=f"Invalid calendar date: {invalid_date_reason} Enter a real calendar date before confirming.",
            follow_up_question='Please provide a valid calendar date (for example "July 15, 2026" or "2026-07-15").',
        )

    if req.category == "deadline" and not TEMPORAL_CONCRETE_PATTERN.search(trimmed):
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            reason=(
                'Deadline answers must state a specific calendar date or numeric timeframe '
                '(for example "July 15, 2026" or "within 6 weeks").'
            ),
            follow_up_question="What exact calendar date or week number should be targeted for launch?",
        )

    if req.category == "pages" and re.fullmatch(r"\$?\d[\d,.]*", trimmed):
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            reason='Please name the required pages or screens (for example "Home, Services, Pricing, Contact").',
            follow_up_question="Which specific pages or screens should be included in that count?",
        )

    conflicts = _check_contradictions(req, trimmed)
    if conflicts:
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_contradictory=True,
            reason=f"Contradiction detected: {conflicts[0]}",
            contradicts_with=conflicts,
            follow_up_question=(
                f'Your reply ("{trimmed}") conflicts with an earlier confirmed detail ({conflicts[0]}). '
                "Which one should apply?"
            ),
        )

    missing_parts, follow_up = _check_incomplete_multipart(req, trimmed)
    if missing_parts:
        return ClarifyEvaluateResponse(
            status="needs_clarification",
            can_confirm=False,
            is_incomplete=True,
            missing_parts=missing_parts,
            reason=f"Incomplete answer—still missing: {', '.join(missing_parts)}.",
            follow_up_question=follow_up,
        )

    return ClarifyEvaluateResponse(
        status="decision_confirmed",
        can_confirm=True,
        is_incomplete=False,
        is_contradictory=False,
        reason=None,
        follow_up_question=None,
    )