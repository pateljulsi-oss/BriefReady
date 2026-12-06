from app.schemas import (
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    CategoryCompleteness,
    ClarificationQuestion,
    CompletenessInfo,
    DecisionCategory,
    Finding,
)


def detect_missing_decisions(
    normalized_text: str,
    confirmed: list[Finding],
    unclear: list[Finding],
) -> list[Finding]:
    """
    Create deterministic Missing findings from the fixed 8-category decision checklist.
    Missing items come from code rules, never from LLM imagination.
    """
    missing: list[Finding] = []
    lowered_text = normalized_text.lower()

    def has_any(cat: DecisionCategory) -> bool:
        return any(f.category == cat for f in confirmed + unclear)

    def has_confirmed(cat: DecisionCategory) -> bool:
        return any(f.category == cat for f in confirmed)

    # 1. Project type
    if not has_any("project_type"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Project type and goal",
                description="The request does not clearly state what type of website, app, or system is needed.",
                category="project_type",
                category_label=CATEGORY_LABELS["project_type"],
                priority="high",
            )
        )

    # 2. Pages / Screens
    if not has_any("pages"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Number and names of pages or screens",
                description="No page count, screen list, or site structure is specified.",
                category="pages",
                category_label=CATEGORY_LABELS["pages"],
                priority="high",
            )
        )

    # 3. Features (and conditional sub-flow checks without inventing features)
    if not has_any("features"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Core features and user actions",
                description="The request does not describe what users must be able to do.",
                category="features",
                category_label=CATEGORY_LABELS["features"],
                priority="high",
            )
        )
    else:
        # If client mentioned ordering or booking, check whether flow rules (payment, confirmation, etc.) are settled
        mentions_flow = any(
            kw in lowered_text for kw in ("order", "book", "booking", "appointment", "checkout")
        )
        mentions_payment_or_rules = any(
            kw in lowered_text for kw in ("payment", "pay ", "stripe", "paypal", "invoice", "free", "calendar")
        )
        if mentions_flow and not mentions_payment_or_rules:
            missing.append(
                Finding(
                    id="",
                    status="missing",
                    title="Booking or ordering workflow details",
                    description=(
                        "Online booking/ordering was mentioned, but payment handling, "
                        "confirmations, and scheduling rules were not stated."
                    ),
                    category="features",
                    category_label=CATEGORY_LABELS["features"],
                    priority="high",
                )
            )

    # 4. Content
    if not has_any("content"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Content creation and source materials",
                description="Who writes the text copy, product/service details, and media assets is unstated.",
                category="content",
                category_label=CATEGORY_LABELS["content"],
                priority="medium",
            )
        )

    # 5. Design direction & branding assets
    if not has_any("design_direction"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Visual style and design direction",
                description="No style preferences, reference examples, or design expectations were provided.",
                category="design_direction",
                category_label=CATEGORY_LABELS["design_direction"],
                priority="medium",
            )
        )

    mentions_brand_infra = any(
        kw in lowered_text for kw in ("logo", "brand", "color", "colour", "domain", "hosting")
    )
    if not mentions_brand_infra:
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Logo, brand guidelines, domain, and hosting",
                description="The request does not state whether brand assets, domain name, and hosting already exist.",
                category="design_direction",
                category_label=CATEGORY_LABELS["design_direction"],
                priority="low",
            )
        )

    # 6. Deadline
    if not has_any("deadline"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Target launch date or deadline",
                description="No target completion date, milestone, or timeline was stated.",
                category="deadline",
                category_label=CATEGORY_LABELS["deadline"],
                priority="high",
            )
        )

    # 7. Responsibilities (initial + post-launch ownership)
    if not has_confirmed("responsibilities") and not has_any("responsibilities"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Client vs. developer responsibilities",
                description="Division of responsibilities for assets, setup, and approvals is not addressed.",
                category="responsibilities",
                category_label=CATEGORY_LABELS["responsibilities"],
                priority="low",
            )
        )

    mentions_maintenance = any(
        kw in lowered_text for kw in ("update", "maintain", "maintenance", "after launch", "ongoing")
    )
    if not mentions_maintenance:
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Post-launch updates and maintenance",
                description="It is unclear who will update content or maintain the project after launch.",
                category="responsibilities",
                category_label=CATEGORY_LABELS["responsibilities"],
                priority="low",
            )
        )

    # 8. Definition of done
    if not has_any("definition_of_done"):
        missing.append(
            Finding(
                id="",
                status="missing",
                title="Definition of done",
                description="No acceptance criteria or testing/launch sign-off conditions were stated.",
                category="definition_of_done",
                category_label=CATEGORY_LABELS["definition_of_done"],
                priority="high",
            )
        )

    # Assign sequential M1, M2, ... IDs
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
            "Measures how many of the 8 fixed decision categories have zero Unclear "
            "or Missing items. It tracks unresolved decisions only—not project quality, "
            "AI confidence, or probability of success."
        ),
        categories=categories_info,
    )