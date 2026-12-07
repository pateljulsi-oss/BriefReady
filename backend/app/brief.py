from app.schemas import (
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    BriefField,
    ClarificationQuestion,
    DecisionCategory,
    DeliverableItem,
    Finding,
)


def _confirmed_summary(
    confirmed: list[Finding], category: DecisionCategory
) -> tuple[str, list[str]]:
    matches = [f for f in confirmed if f.category == category]
    if not matches:
        return "To be confirmed", []
    text = "; ".join(f.title for f in matches)
    ids = [f.id for f in matches]
    return text, ids


def _hint_for_category(unclear: list[Finding], category: DecisionCategory) -> str | None:
    quotes = [
        f'"{f.evidence.quote}"'
        for f in unclear
        if f.category == category and f.evidence is not None
    ]
    if not quotes:
        return None
    return f"client said {', '.join(quotes)}"


def _questions_for_category(
    questions: list[ClarificationQuestion],
    category: DecisionCategory,
    unclear: list[Finding],
    missing: list[Finding],
) -> list[str]:
    cat_finding_ids = {f.id for f in (unclear + missing) if f.category == category}
    q_ids: list[str] = []
    for q in questions:
        if q.category == category or any(fid in cat_finding_ids for fid in q.finding_ids):
            if q.id not in q_ids:
                q_ids.append(q.id)
    return q_ids


def build_project_brief(
    confirmed: list[Finding],
    unclear: list[Finding],
    missing: list[Finding],
    questions: list[ClarificationQuestion],
) -> list[BriefField]:
    """
    Build the editable project brief from a fixed Python template.
    Only Confirmed findings may populate confirmed fields; everything else says 'To be confirmed'.
    """
    fields: list[BriefField] = []

    def add_category_field(
        key: str,
        label: str,
        category: DecisionCategory,
        custom_findings: list[Finding] | None = None,
    ) -> None:
        if custom_findings is not None:
            val = "; ".join(f.title for f in custom_findings) if custom_findings else "To be confirmed"
            src_ids = [f.id for f in custom_findings]
        else:
            val, src_ids = _confirmed_summary(confirmed, category)

        has_blockers = any(f.category == category for f in (unclear + missing))
        is_fully_settled = len(src_ids) > 0 and not has_blockers and val != "To be confirmed"
        has_confirmed_value = len(src_ids) > 0 and val != "To be confirmed"

        fields.append(
            BriefField(
                key=key,
                label=label,
                value=val,
                is_confirmed=has_confirmed_value,
                source_finding_ids=src_ids,
                asked_in_question_ids=_questions_for_category(
                    questions, category, unclear, missing
                ),
                client_hint=None if is_fully_settled else _hint_for_category(unclear, category),
                edited_by_user=False,
            )
        )

    # 1. Project overview
    add_category_field("project_overview", "Project overview", "project_type")

    # 2. Confirmed requirements
    if confirmed:
        all_conf_text = "; ".join(f"{f.title} ({f.id})" for f in confirmed)
        all_conf_ids = [f.id for f in confirmed]
    else:
        all_conf_text = "To be confirmed"
        all_conf_ids = []

    fields.append(
        BriefField(
            key="confirmed_requirements",
            label="Confirmed requirements",
            value=all_conf_text,
            is_confirmed=len(confirmed) > 0,
            source_finding_ids=all_conf_ids,
            asked_in_question_ids=[],
            client_hint=None,
            edited_by_user=False,
        )
    )

    # 3. Confirmed features
    add_category_field("confirmed_features", "Confirmed features", "features")

    # 4. Pages or screens
    add_category_field("pages", "Pages or screens", "pages")

    # 5. Deliverables
    deliverable_findings = [
        f for f in confirmed if f.category in ("project_type", "features", "pages")
    ]
    fields.append(
        BriefField(
            key="deliverables",
            label="Deliverables",
            value="; ".join(f.title for f in deliverable_findings)
            if deliverable_findings
            else "To be confirmed",
            is_confirmed=len(deliverable_findings) > 0,
            source_finding_ids=[f.id for f in deliverable_findings],
            asked_in_question_ids=_questions_for_category(
                questions, "pages", unclear, missing
            ),
            client_hint=None,
            edited_by_user=False,
        )
    )

    # 6. Client responsibilities
    client_resp = [
        f
        for f in confirmed
        if f.category == "responsibilities"
        and "developer" not in f.title.lower()
        and "developer" not in f.description.lower()
    ]
    add_category_field(
        "client_responsibilities",
        "Client responsibilities",
        "responsibilities",
        custom_findings=client_resp,
    )

    # 7. Developer responsibilities
    dev_resp = [
        f
        for f in confirmed
        if f.category == "responsibilities"
        and ("developer" in f.title.lower() or "developer" in f.description.lower())
    ]
    add_category_field(
        "developer_responsibilities",
        "Developer responsibilities",
        "responsibilities",
        custom_findings=dev_resp,
    )

    # 8. Deadline and constraints
    add_category_field("deadline_constraints", "Deadline and timeline", "deadline")

    # 8b. Dedicated Constraints (budget, platform, tech stack, security, performance)
    add_category_field(
        "constraints",
        "Constraints (budget, platform, tech, security)",
        "constraints",
    )

    # 9. Unresolved decisions
    unresolved_labels = []
    for cat in ALL_CATEGORIES:
        has_c = any(f.category == cat for f in confirmed)
        has_u = any(f.category == cat for f in unclear)
        has_m = any(f.category == cat for f in missing)
        if not has_c or has_u or has_m:
            unresolved_labels.append(CATEGORY_LABELS[cat])

    fields.append(
        BriefField(
            key="unresolved_decisions",
            label="Unresolved decisions",
            value=", ".join(unresolved_labels)
            if unresolved_labels
            else f"None — all {len(ALL_CATEGORIES)} decision categories resolved",
            is_confirmed=len(unresolved_labels) == 0,
            source_finding_ids=[],
            asked_in_question_ids=[q.id for q in questions],
            client_hint=f"{len(questions)} open clarification question(s)" if questions else None,
            edited_by_user=False,
        )
    )

    # 10. Definition of done
    add_category_field(
        "definition_of_done", "Definition of done", "definition_of_done"
    )

    # Supporting context fields
    add_category_field("design_direction", "Design direction", "design_direction")
    add_category_field("content", "Content & assets", "content")

    return fields


def build_deliverables_checklist(
    confirmed: list[Finding],
    missing: list[Finding],
) -> list[DeliverableItem]:
    """
    Build the deliverables checklist strictly from Confirmed findings.
    Never automatically marks items complete.
    """
    items: list[DeliverableItem] = []

    confirmed_deliverables = [
        f for f in confirmed if f.category in ("project_type", "features", "pages")
    ]
    for idx, finding in enumerate(confirmed_deliverables, start=1):
        items.append(
            DeliverableItem(
                id=f"D{idx}",
                text=finding.title,
                finding_id=finding.id,
                quote=finding.evidence.quote if finding.evidence else None,
                is_confirmed=True,
                completed=False,
            )
        )

    unresolved_categories = (
        "pages",
        "features",
        "content",
        "design_direction",
        "constraints",
        "definition_of_done",
    )
    unresolved_idx = 1
    for m in missing:
        if m.category in unresolved_categories:
            items.append(
                DeliverableItem(
                    id=f"TBC-{unresolved_idx}",
                    text=m.title,
                    finding_id=m.id,
                    quote=None,
                    is_confirmed=False,
                    completed=False,
                )
            )
            unresolved_idx += 1

    return items