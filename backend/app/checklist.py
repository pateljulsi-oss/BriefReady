import re

from app.schemas import (
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    CategoryCompleteness,
    ClarificationQuestion,
    CompletenessInfo,
    DecisionCategory,
    Finding,
)

BOOKING_ORDER_PATTERN = re.compile(
    r"\b(book|booking|bookings|appointment|appointments|order|orders|ordering|"
    r"checkout|cart|reservation|reservations|e-?commerce|online store|online shop)\b",
    flags=re.IGNORECASE,
)

EXPLICIT_PAGE_COUNT_PATTERN = re.compile(
    r"\b(\d+\s*-?\s*(?:page|pages|screen|screens)|one-page|single-page|single page)\b",
    flags=re.IGNORECASE,
)

NAMED_PAGE_TERMS = (
    "home",
    "about",
    "services",
    "pricing",
    "contact",
    "menu",
    "faq",
    "blog",
    "portfolio",
    "login",
    "signup",
    "dashboard",
    "profile",
    "settings",
    "checkout",
    "cart",
    "catalog",
    "booking",
)

MULTI_USER_PATTERN = re.compile(
    r"\b(login|log in|sign in|signup|sign up|account|accounts|portal|dashboard|"
    r"member|members|admin|role|roles|staff|employee|employees|internal tool|team)\b",
    flags=re.IGNORECASE,
)

NEGATED_MULTI_USER_PATTERN = re.compile(
    r"\b(?:no|not|without|don't\s+need|do\s+not\s+need|skip|exclude)\s+"
    r"(?:user\s+)?(?:login|log\s+in|sign\s+in|signup|sign\s+up|accounts?|admin|dashboard)\b",
    flags=re.IGNORECASE,
)

ROLE_DETAILS_PATTERN = re.compile(
    r"\b(admin|administrator|staff|manager|member|guest|customer|viewer|editor)\b.*\b"
    r"(role|roles|permission|permissions|access|only|can|cannot)\b",
    flags=re.IGNORECASE,
)

CONCRETE_DATE_PATTERN = re.compile(
    r"\b(?:by|before|on)\s+(?:jan|january|feb|february|mar|march|apr|april|may|"
    r"jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|"
    r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}[/-]\d{1,2})\b",
    flags=re.IGNORECASE,
)

BUDGET_PATTERN = re.compile(
    r"(\$\s*\d|\b\d[\d,]*\s*(?:usd|eur|gbp|inr|rs|dollars|euros)\b|"
    r"\b(?:budget|cost|price|cheap|affordable|budget-friendly|low-cost|inexpensive)\b)",
    flags=re.IGNORECASE,
)

TECH_CONSTRAINT_PATTERN = re.compile(
    r"\b(ios|android|wordpress|shopify|webflow|react|next\.?js|python|fastapi|"
    r"gdpr|hipaa|soc2|sso|oauth|wcag|accessibility|seconds|latency|uptime|aws|vercel|netlify|"
    r"scalable|high[-\s]performance|secure)\b",
    flags=re.IGNORECASE,
)


def detect_missing_decisions(
    normalized_text: str,
    confirmed: list[Finding],
    unclear: list[Finding],
) -> list[Finding]:
    """
    Evaluate independent decision slots across the fixed categories (including constraints).
    Handles negated exclusions without falsely triggering positive feature/workflow gaps.
    """
    missing: list[Finding] = []
    lowered_text = normalized_text.lower()
    genuine_unclear = [
        u
        for u in unclear
        if not (u.downgraded and (u.evidence is None or not u.evidence.claim_supported))
    ]
    all_extracted = confirmed + genuine_unclear

    def add_missing(
        category: DecisionCategory,
        title: str,
        description: str,
        priority: str,
    ) -> None:
        missing.append(
            Finding(
                id="",
                status="missing",
                title=title,
                description=description,
                category=category,
                category_label=CATEGORY_LABELS[category],
                priority=priority,  # type: ignore[arg-type]
            )
        )

    def has_confirmed_in(cat: DecisionCategory) -> bool:
        return any(f.category == cat for f in confirmed)

    def has_any_in(cat: DecisionCategory) -> bool:
        return any(f.category == cat for f in all_extracted)

    # 1. Project type slot
    if not has_any_in("project_type"):
        add_missing(
            "project_type",
            "Project type and goal",
            "The request does not clearly state what type of website, app, or tool is needed.",
            "high",
        )

    # 2. Pages / Screens inventory slot
    named_page_hits = sum(
        1 for term in NAMED_PAGE_TERMS if re.search(rf"\b{term}\b", lowered_text)
    )
    has_full_page_scope = has_confirmed_in("pages") and (
        bool(EXPLICIT_PAGE_COUNT_PATTERN.search(lowered_text)) or named_page_hits >= 3
    )
    has_unclear_pages = any(f.category == "pages" for f in genuine_unclear)
    if not has_full_page_scope and not has_unclear_pages:
        if has_confirmed_in("pages"):
            add_missing(
                "pages",
                "Remaining pages or complete screen count",
                "At least one page or screen was mentioned, but the full list and total count remain unconfirmed.",
                "high",
            )
        else:
            add_missing(
                "pages",
                "Number and names of pages or screens",
                "No page count, screen list, or navigation structure is specified.",
                "high",
            )

    # 3. Features slots
    if not has_any_in("features"):
        add_missing(
            "features",
            "Core features and user actions",
            "The request does not describe what users must be able to do.",
            "high",
        )
    else:
        text_for_roles = NEGATED_MULTI_USER_PATTERN.sub("", lowered_text)
        if MULTI_USER_PATTERN.search(text_for_roles) and not ROLE_DETAILS_PATTERN.search(
            lowered_text
        ):
            add_missing(
                "features",
                "User roles and access permissions",
                "Accounts, portals, dashboards, or multi-user access were mentioned without specifying user roles or permissions.",
                "high",
            )

        text_for_flow = re.sub(r"\bin\s+order\s+to\b", "", lowered_text)
        if BOOKING_ORDER_PATTERN.search(text_for_flow):
            mentions_explicit_payment_choice = bool(
                re.search(
                    r"\b(stripe|paypal|razorpay|square|cash on delivery|pay on pickup|bank transfer|"
                    r"free|no payment|no online payment|without payment|do not include (?:online )?payment|unpaid)\b",
                    lowered_text,
                )
            )
            if not mentions_explicit_payment_choice:
                add_missing(
                    "features",
                    "Booking/ordering workflow: payment and pricing",
                    "Online booking or ordering was mentioned without stating whether payment is required, which provider/methods to accept, or pay-later rules.",
                    "high",
                )

            mentions_scheduling_or_fulfillment = bool(
                re.search(
                    r"\b(pickup|delivery|shipping|timezone|time zone|availability|slot duration|business hours)\b",
                    lowered_text,
                )
            )
            if not mentions_scheduling_or_fulfillment:
                add_missing(
                    "features",
                    "Booking/ordering workflow: scheduling or fulfillment",
                    "Scheduling rules (slot duration, staff availability, time zones) or fulfillment rules (pickup, delivery, shipping) were not specified.",
                    "high",
                )

            mentions_confirmations = bool(
                re.search(
                    r"\b(instant confirmation|manual approval|confirmation email|email confirmation|sms confirmation|receipt)\b",
                    lowered_text,
                )
            )
            if not mentions_confirmations:
                add_missing(
                    "features",
                    "Booking/ordering workflow: confirmations",
                    "It is unstated whether bookings/orders confirm automatically or require manual approval, and how notifications are sent.",
                    "medium",
                )

            mentions_cancellations = bool(
                re.search(
                    r"\b(cancel|cancellation|reschedule|rescheduling|refund|refunds)\b",
                    lowered_text,
                )
            )
            if not mentions_cancellations:
                add_missing(
                    "features",
                    "Booking/ordering workflow: cancellation and refund policy",
                    "No rules were stated for cancellations, rescheduling, or refunds.",
                    "low",
                )

    # 4. Content independent slots
    mentions_copy_owner = bool(
        re.search(
            r"\b(we will provide|i'll send|i will send|client will provide|you write|developer writes|copy is ready)\b"
            r"[^.\n]{0,40}\b(text|copy|copywriting|content|articles|descriptions)\b",
            lowered_text,
        )
        or re.search(
            r"\b(text|copy|copywriting|content)\b[^.\n]{0,30}\b(provided|ready|supplied|written by)\b",
            lowered_text,
        )
    )
    if not mentions_copy_owner:
        add_missing(
            "content",
            "Who writes and supplies text copy",
            "It is not confirmed who will write or supply the written copy, descriptions, and labels.",
            "medium",
        )

    mentions_media = bool(
        re.search(r"\b(photo|photos|image|images|picture|pictures|video|videos|media|assets)\b", lowered_text)
    )
    mentions_media_specs = bool(
        re.search(r"\b\d+\s*(?:photo|photos|image|images|video|videos)\b", lowered_text)
        or re.search(r"\b(jpg|jpeg|png|svg|webp|mp4|resolution|dimensions|format)\b", lowered_text)
    )
    if (mentions_media or not has_confirmed_in("content")) and not mentions_media_specs:
        add_missing(
            "content",
            "Media quantity and required file formats",
            "The number of images/media assets and their required formats or dimensions are not stated.",
            "medium",
        )

    mentions_content_delivery = bool(
        CONCRETE_DATE_PATTERN.search(lowered_text)
        and re.search(r"\b(text|copy|photo|photos|image|images|logo|content|assets|files)\b", lowered_text)
    ) or bool(re.search(r"\b(content is ready|files are ready|already have all content)\b", lowered_text))
    if not mentions_content_delivery:
        add_missing(
            "content",
            "Content and asset delivery deadline",
            "No date is stated for when the client will deliver text copy, photos, or media assets.",
            "medium",
        )

    # 5. Design direction & branding assets slots
    if not has_any_in("design_direction"):
        add_missing(
            "design_direction",
            "Visual style and design direction",
            "No style preferences, reference examples, or design expectations were provided.",
            "medium",
        )

    mentions_brand_infra = any(
        kw in lowered_text
        for kw in ("logo", "brand", "color", "colour", "domain", "hosting", "app store", "play store")
    )
    if not mentions_brand_infra:
        add_missing(
            "design_direction",
            "Logo, brand guidelines, domain, and hosting",
            "The request does not state whether brand assets, domain, hosting, or store accounts already exist.",
            "low",
        )

    # 6. Deadline slot
    if not has_any_in("deadline"):
        add_missing(
            "deadline",
            "Target launch date or deadline",
            "No target completion date, milestone, or timeline was stated.",
            "high",
        )

    # 7. Constraints independent slots
    has_confirmed_budget = any(
        f.category == "constraints" and BUDGET_PATTERN.search(f"{f.title} {f.description}")
        for f in confirmed
    )
    if not BUDGET_PATTERN.search(lowered_text) and not has_confirmed_budget:
        add_missing(
            "constraints",
            "Budget limits or cost constraints",
            "No budget range, maximum cap, or cost constraint was stated.",
            "medium",
        )

    has_confirmed_tech = any(
        f.category == "constraints" and not BUDGET_PATTERN.search(f.title)
        for f in confirmed
    )
    if not TECH_CONSTRAINT_PATTERN.search(lowered_text) and not has_confirmed_tech:
        add_missing(
            "constraints",
            "Technical, platform, or compliance constraints",
            "Required technologies, platform restrictions, performance expectations, or security/compliance standards were not stated.",
            "medium",
        )

    # 8. Responsibilities slots
    if not has_confirmed_in("responsibilities") and not has_any_in("responsibilities"):
        add_missing(
            "responsibilities",
            "Client vs. developer responsibilities",
            "Division of responsibilities for assets, setup, and approvals is not addressed.",
            "low",
        )

    mentions_maintenance = any(
        kw in lowered_text
        for kw in ("update", "maintain", "maintenance", "after launch", "ongoing")
    )
    if not mentions_maintenance:
        add_missing(
            "responsibilities",
            "Post-launch updates and maintenance",
            "It is unclear who will update content or maintain the project after launch.",
            "low",
        )

    # 9. Definition of done slots
    if not has_any_in("definition_of_done"):
        add_missing(
            "definition_of_done",
            "Definition of done",
            "No acceptance criteria or testing/launch sign-off conditions were stated.",
            "high",
        )

    mentions_compat = bool(
        re.search(
            r"\b(mobile and desktop|desktop and mobile|ios and android|chrome|safari|firefox|responsive|cross-browser)\b",
            lowered_text,
        )
    )
    if not mentions_compat:
        add_missing(
            "definition_of_done",
            "Supported devices, browsers, and platforms",
            "Target devices (desktop, mobile, iOS/Android) and browser compatibility requirements were not stated.",
            "medium",
        )

    for idx, item in enumerate(missing, start=1):
        item.id = f"M{idx}"

    return missing


def compute_completeness(
    confirmed: list[Finding],
    unclear: list[Finding],
    missing: list[Finding],
    questions: list[ClarificationQuestion],
) -> CompletenessInfo:
    """
    Deterministically compute unresolved decision categories.
    A category is resolved ONLY when it has >= 1 Confirmed finding and 0 Unclear/Missing findings.
    """
    categories_info: list[CategoryCompleteness] = []
    resolved_count = 0

    for cat in ALL_CATEGORIES:
        cat_confirmed = [f.id for f in confirmed if f.category == cat]
        cat_unclear = [f.id for f in unclear if f.category == cat]
        cat_missing = [f.id for f in missing if f.category == cat]
        cat_questions = [q.id for q in questions if q.category == cat]

        is_resolved = (
            len(cat_confirmed) > 0
            and len(cat_unclear) == 0
            and len(cat_missing) == 0
        )
        if is_resolved:
            resolved_count += 1

        categories_info.append(
            CategoryCompleteness(
                category=cat,
                label=CATEGORY_LABELS[cat],
                resolved=is_resolved,
                finding_ids=cat_confirmed + cat_unclear + cat_missing,
                question_ids=cat_questions,
            )
        )

    return CompletenessInfo(
        resolved_count=resolved_count,
        total_count=len(ALL_CATEGORIES),
        explanation=(
            f"Measures how many of the {len(ALL_CATEGORIES)} fixed decision categories have zero Unclear "
            "or Missing items. It tracks unresolved decisions only—not project quality, "
            "AI confidence, or probability of success."
        ),
        categories=categories_info,
    )