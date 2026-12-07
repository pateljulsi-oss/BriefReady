from app.schemas import ClarificationQuestion, DecisionCategory, Finding, Priority

PRIORITY_ORDER: dict[Priority, int] = {
    "high": 0,
    "medium": 1,
    "low": 2,
}

CATEGORY_DEFAULT_PRIORITY: dict[DecisionCategory, Priority] = {
    "project_type": "high",
    "pages": "high",
    "features": "high",
    "deadline": "high",
    "constraints": "high",
    "definition_of_done": "high",
    "content": "medium",
    "design_direction": "medium",
    "responsibilities": "low",
}


def _question_for_unclear_group(
    category: DecisionCategory, items: list[Finding]
) -> tuple[str, str, Priority]:
    quotes = [
        f'"{item.evidence.quote}"'
        for item in items
        if item.evidence is not None
    ]
    quote_summary = ", ".join(quotes) if quotes else "the wording provided"

    if category == "deadline":
        return (
            f"You mentioned {quote_summary}—what is the exact target date the project must be live?",
            "Timeline ambiguity blocks realistic scoping, scheduling, and quoting.",
            "high",
        )
    if category == "constraints":
        return (
            f"You mentioned {quote_summary}—what exact budget limit, technical restriction, or measurable performance/security standard applies?",
            "Ambiguous constraints lead to mismatched technical choices or budget overruns.",
            "high",
        )
    if category == "design_direction":
        return (
            f"You described the look as {quote_summary}. Can you share 2–3 example websites or apps whose style you like?",
            "Subjective style terms need concrete visual references before design work starts.",
            "medium",
        )
    if category == "content":
        return (
            f"Regarding {quote_summary}, what is the approximate volume, format, and date you can send those materials?",
            "Unclear content quantities and delivery dates delay layout and launch.",
            "medium",
        )
    if category == "features":
        return (
            f"Could you clarify what {quote_summary} should include in practice (key user actions and edge cases)?",
            "Ambiguous feature scope is the main cause of rework and budget disputes.",
            "high",
        )

    first = items[0]
    return (
        f"Could you clarify what you mean by {quote_summary} ({first.title.lower()})?",
        first.reason or "Needs concrete clarification before starting work.",
        CATEGORY_DEFAULT_PRIORITY.get(category, "medium"),
    )


def _question_for_missing_item(item: Finding) -> tuple[str, str, Priority]:
    title_lower = item.title.lower()

    if item.category == "pages" and "remaining" in title_lower:
        return (
            "Besides the page(s) already mentioned, which other pages or screens do you need, and what is the total count?",
            "Knowing the full page/screen list prevents hidden scope growth.",
            "high",
        )
    if item.category == "pages":
        return (
            "Which specific pages or screens do you need (for example Home, Services, About, Contact)? Please list them.",
            "Page or screen count directly determines design and build effort.",
            "high",
        )
    if "user roles" in title_lower:
        return (
            "Which user roles are needed (e.g., admin, staff, customer/member), and what should each role be able to see or edit?",
            "Role-based permissions affect authentication, UI views, and security.",
            "high",
        )
    if "payment and pricing" in title_lower:
        return (
            "For online booking or ordering, is payment required upfront, pay-on-pickup/invoice, or free—and which payment methods/providers should be supported?",
            "Payment rules determine third-party integrations, compliance, and build effort.",
            "high",
        )
    if "scheduling or fulfillment" in title_lower:
        return (
            "How should scheduling (time-slot duration, availability, time zones) or fulfillment (pickup, local delivery, shipping) work?",
            "Workflow rules must be settled before designing data flows or calendars.",
            "high",
        )
    if "confirmations" in title_lower:
        return (
            "When a booking or order is submitted, should it confirm automatically or wait for manual approval, and how should notifications be sent?",
            "Determines booking state rules and email/SMS notification scope.",
            "medium",
        )
    if "cancellation and refund" in title_lower:
        return (
            "What is your cancellation, rescheduling, or refund policy for bookings or orders?",
            "Clarifies edge-case business rules before launch.",
            "low",
        )
    if item.category == "features":
        return (
            "What are the must-have features and actions users need to complete on day one?",
            "Core features define project scope and estimate.",
            "high",
        )
    if item.category == "deadline":
        return (
            "What is your target launch date, and are there any fixed external deadlines?",
            "A clear deadline is required to plan milestones and feasibility.",
            "high",
        )
    if item.category == "constraints" and "budget" in title_lower:
        return (
            "What is your target budget range or maximum spending cap for this project, if any?",
            "Budget constraints determine feasible scope, stack, and third-party tools.",
            "medium",
        )
    if item.category == "constraints":
        return (
            "Are there any required technologies, platforms (iOS/Android/web), performance targets, or security/compliance restrictions?",
            "Technical and compliance constraints directly shape architecture and hosting choices.",
            "medium",
        )
    if "supported devices" in title_lower:
        return (
            "Which devices, screen sizes, or platforms must be supported (desktop, mobile web, iOS, Android, specific browsers)?",
            "Device and platform targets affect UI layout, testing effort, and acceptance.",
            "medium",
        )
    if item.category == "definition_of_done":
        return (
            "What must be working and verified for you to consider the project finished and ready to launch?",
            "Clear acceptance criteria prevent end-of-project misunderstandings.",
            "high",
        )
    if item.category == "project_type":
        return (
            "What type of product are we building (marketing website, web app, mobile app, internal tool) and what is its main goal?",
            "Project type drives technical stack and scope.",
            "high",
        )
    if "writes and supplies text copy" in title_lower:
        return (
            "Who will write the written text copy (headings, descriptions, policies) for each page or screen?",
            "Copywriting ownership determines who is blocked before design and launch.",
            "medium",
        )
    if "media quantity" in title_lower:
        return (
            "Approximately how many photos, images, or media files will be used, and in what formats/resolution will they be provided?",
            "Asset counts and formats affect layout, optimization, and asset prep.",
            "medium",
        )
    if "content and asset delivery" in title_lower:
        return (
            "By what exact date will all text copy, photos, and assets be delivered so development is not delayed?",
            "Late content delivery is one of the most common causes of missed launch dates.",
            "medium",
        )
    if item.category == "content":
        return (
            "Who will write the text copy and provide images or data, and when will they be ready?",
            "Missing content ownership often stalls project delivery.",
            "medium",
        )
    if item.category == "design_direction" and "logo" in title_lower:
        return (
            "Do you already have a logo, brand colors, domain name, and hosting, or do any of those need to be set up?",
            "Clarifies whether branding and infrastructure setup are part of scope.",
            "low",
        )
    if item.category == "design_direction":
        return (
            "Do you have any reference websites/apps or brand guidelines we should follow for the visual design?",
            "Establishes clear visual expectations before design begins.",
            "medium",
        )
    if "post-launch" in title_lower:
        return (
            "After launch, who will update content and handle ongoing maintenance?",
            "Determines whether an admin/CMS interface or maintenance plan is needed.",
            "low",
        )

    return (
        f"Could you clarify your expectations for {item.title.lower()}?",
        item.description,
        item.priority,
    )


def generate_questions(
    unclear: list[Finding],
    missing: list[Finding],
) -> list[ClarificationQuestion]:
    """
    Generate prioritized clarification questions strictly from Unclear and Missing findings.
    Confirmed findings never generate questions.
    """
    draft_questions: list[tuple[Priority, DecisionCategory, str, str, list[str]]] = []

    unclear_by_category: dict[DecisionCategory, list[Finding]] = {}
    for item in unclear:
        unclear_by_category.setdefault(item.category, []).append(item)

    for cat, items in unclear_by_category.items():
        downgraded_items = [i for i in items if i.downgraded and i.evidence is None]
        regular_items = [i for i in items if not (i.downgraded and i.evidence is None)]

        if regular_items:
            q_text, reason, prio = _question_for_unclear_group(cat, regular_items)
            draft_questions.append(
                (prio, cat, q_text, reason, [i.id for i in regular_items])
            )

        for d_item in downgraded_items:
            draft_questions.append(
                (
                    d_item.priority,
                    cat,
                    f"Did you intend to include '{d_item.title}' as a confirmed requirement?",
                    "This item was flagged for confirmation because no exact matching quote was found.",
                    [d_item.id],
                )
            )

    for m_item in missing:
        q_text, reason, prio = _question_for_missing_item(m_item)
        draft_questions.append((prio, m_item.category, q_text, reason, [m_item.id]))

    draft_questions.sort(key=lambda entry: PRIORITY_ORDER[entry[0]])

    questions: list[ClarificationQuestion] = []
    finding_lookup: dict[str, Finding] = {f.id: f for f in (unclear + missing)}

    for idx, (prio, cat, q_text, reason, f_ids) in enumerate(draft_questions, start=1):
        q_id = f"Q{idx}"
        questions.append(
            ClarificationQuestion(
                id=q_id,
                question=q_text,
                reason=reason,
                finding_ids=f_ids,
                category=cat,
                priority=prio,
            )
        )
        for fid in f_ids:
            if fid in finding_lookup:
                finding_lookup[fid].related_question_id = q_id
                finding_lookup[fid].related_question_text = q_text

    return questions