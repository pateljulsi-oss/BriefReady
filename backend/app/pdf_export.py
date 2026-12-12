from datetime import datetime, timezone
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.clarify import evaluate_clarification_answer
from app.evidence import (
    _flag_internal_contradictions,
    _spans_overlap,
    verify_claim_support,
    verify_quote,
)
from app.schemas import (
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    BriefExportRequest,
    BriefField,
    ClarificationQuestion,
    ClarificationStatus,
    ClarifyEvaluateRequest,
    DeliverableItem,
    Finding,
    LLMExtractionItem,
)
from app.vague_terms import detect_vague_terms

PLUM = colors.HexColor("#40263B")
TERRACOTTA = colors.HexColor("#C65D3B")
PARCHMENT = colors.HexColor("#F7F0E5")
CREAM = colors.HexColor("#FFF9F1")
UMBER = colors.HexColor("#75432F")
CHARCOAL = colors.HexColor("#282321")
BORDER_WARM = colors.HexColor("#D7C7B8")
MUTED_ROSE = colors.HexColor("#E8C5B7")


class NumberedCanvas(canvas.Canvas):
    """Two-pass canvas adding crisp 'Page X of Y' footers on every page."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states: list[dict] = []

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        total_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_footer(total_pages)
            super().showPage()
        super().save()

    def _draw_footer(self, page_count: int) -> None:
        page_width, _ = self._pagesize
        self.saveState()
        self.setStrokeColor(BORDER_WARM)
        self.setLineWidth(0.6)
        self.line(18 * mm, 14 * mm, page_width - 18 * mm, 14 * mm)
        self.setFont("Helvetica", 8)
        self.setFillColor(UMBER)
        self.drawString(
            18 * mm,
            9.5 * mm,
            "BriefReady — Evidence-Based Project Brief (Draft for Client & Developer Review)",
        )
        self.drawRightString(
            page_width - 18 * mm,
            9.5 * mm,
            f"Page {self._pageNumber} of {page_count}",
        )
        self.restoreState()


def _safe_text(value: str | None) -> str:
    """Escape XML entities and coerce characters outside cp1252 safely for ReportLab Helvetica."""
    if not value:
        return ""
    latin_safe = value.encode("cp1252", errors="replace").decode("cp1252")
    return escape(latin_safe).replace("\n", "<br/>")


def _evaluate_question_for_export(
    q: ClarificationQuestion,
    q_by_id: dict[str, ClarificationQuestion],
    confirmed_titles: list[str],
    confirmed_answers: dict[str, str],
):
    """Build a ClarifyEvaluateRequest for `q` and run the authoritative backend evaluator."""
    parent_question: str | None = None
    parent_answer: str | None = None
    if q.parent_question_id and q.parent_question_id in q_by_id:
        parent_obj = q_by_id[q.parent_question_id]
        parent_question = parent_obj.question
        raw_parent_ans = parent_obj.answer.split(" | Follow-up ")[0].strip()
        parent_answer = raw_parent_ans or None

    eval_req = ClarifyEvaluateRequest(
        question_id=q.id,
        question=q.question,
        category=q.category,
        answer=q.answer,
        confirmed_items=confirmed_titles,
        confirmed_answers={
            qid: ans
            for qid, ans in confirmed_answers.items()
            if qid != q.id and qid != q.parent_question_id
        },
        parent_question=parent_question,
        parent_answer=parent_answer,
        target_missing_parts=list(q.target_missing_parts),
    )
    return evaluate_clarification_answer(eval_req)


def _revalidate_questions(
    raw_questions: list[ClarificationQuestion],
    revalidated_confirmed: list[Finding],
) -> tuple[list[ClarificationQuestion], set[str], dict[str, str], list[str]]:
    """
    Independently validate every client-supplied ClarificationQuestion using `clarify.py`.
    Never treats `resolved=True` or `clarification_status='decision_confirmed'` as proof.
    """
    confirmed_titles = [f.title for f in revalidated_confirmed]
    q_by_id = {q.id: q for q in raw_questions}
    notes: list[str] = []

    # Pass 1: evaluate individual answers for questions the client marked confirmed
    provisional_answers: dict[str, str] = {}
    for q in raw_questions:
        client_claimed_confirmed = (
            q.resolved or q.clarification_status == "decision_confirmed"
        )
        if not client_claimed_confirmed:
            continue
        eval_res = _evaluate_question_for_export(
            q, q_by_id, confirmed_titles, {}
        )
        if eval_res.can_confirm and q.answer.strip():
            provisional_answers[q.id] = q.answer.strip()

    # Pass 2: re-evaluate with peer confirmed answers to catch cross-question conflicts
    pass2_valid_ids: set[str] = set()
    eval_cache: dict[str, object] = {}
    for q in raw_questions:
        client_claimed_confirmed = (
            q.resolved or q.clarification_status == "decision_confirmed"
        )
        if not client_claimed_confirmed:
            continue
        eval_res = _evaluate_question_for_export(
            q, q_by_id, confirmed_titles, provisional_answers
        )
        eval_cache[q.id] = eval_res
        if eval_res.can_confirm and q.answer.strip():
            pass2_valid_ids.add(q.id)

    # Ensure parent questions cannot remain confirmed if any child follow-up failed validation
    final_valid_ids = set(pass2_valid_ids)
    for q in raw_questions:
        if q.id not in final_valid_ids:
            continue
        children = [c for c in raw_questions if c.parent_question_id == q.id]
        if any(c.id not in pass2_valid_ids for c in children):
            final_valid_ids.discard(q.id)

    revalidated_questions: list[ClarificationQuestion] = []
    valid_answers: dict[str, str] = {}

    for q in raw_questions:
        q_copy = q.model_copy(deep=True)
        client_claimed_confirmed = (
            q.resolved or q.clarification_status == "decision_confirmed"
        )

        if not client_claimed_confirmed:
            # Never auto-promote an unconfirmed note during PDF export
            q_copy.resolved = False
            if q_copy.clarification_status == "decision_confirmed":
                q_copy.clarification_status = (
                    "answer_received_unresolved"
                    if q_copy.answer.strip()
                    else "awaiting_answer"
                )
            revalidated_questions.append(q_copy)
            continue

        if q_copy.id in final_valid_ids:
            q_copy.resolved = True
            q_copy.clarification_status = "decision_confirmed"
            q_copy.clarification_note = None
            q_copy.is_incomplete = False
            q_copy.is_contradictory = False
            valid_answers[q_copy.id] = q_copy.answer.strip()
        else:
            eval_res = eval_cache.get(q_copy.id)
            if eval_res is not None and not eval_res.can_confirm:  # type: ignore[attr-defined]
                status_val: ClarificationStatus = eval_res.status  # type: ignore[attr-defined]
                reason_val: str = (
                    eval_res.reason  # type: ignore[attr-defined]
                    or "Clarification answer is incomplete, ambiguous, or contradictory."
                )
                q_copy.resolved = False
                q_copy.clarification_status = status_val
                q_copy.clarification_note = reason_val
                q_copy.follow_up_question = eval_res.follow_up_question  # type: ignore[attr-defined]
                q_copy.is_incomplete = eval_res.is_incomplete  # type: ignore[attr-defined]
                q_copy.is_contradictory = eval_res.is_contradictory  # type: ignore[attr-defined]
                notes.append(
                    f"{q_copy.id}: clarification rejected during PDF verification ({reason_val})"
                )
            else:
                q_copy.resolved = False
                q_copy.clarification_status = "needs_clarification"
                q_copy.clarification_note = (
                    "Linked follow-up question(s) could not be verified as confirmed."
                )
                q_copy.is_incomplete = True
                notes.append(
                    f"{q_copy.id}: parent clarification downgraded because linked follow-up failed verification."
                )

        revalidated_questions.append(q_copy)

    return revalidated_questions, final_valid_ids, valid_answers, notes


def _value_matches_verified_sources(
    supplied_value: str,
    surviving_objs: list[Finding],
    valid_q_ids: list[str],
    valid_q_answers: dict[str, str],
    field_key: str,
) -> tuple[bool, str]:
    """
    Verify that a non-user-edited BriefField's value matches the verified findings
    and/or verified clarification answers (never trusting arbitrary client text).
    Returns (is_grounded, canonical_verified_value).
    """
    supplied_norm = " ".join(supplied_value.strip().split())

    if field_key == "confirmed_requirements":
        canonical = "; ".join(f"{f.title} ({f.id})" for f in surviving_objs)
        return (
            supplied_norm == " ".join(canonical.split()),
            canonical or "To be confirmed",
        )

    base_titles = "; ".join(f.title for f in surviving_objs)
    answers_only = [valid_q_answers[qid] for qid in valid_q_ids if qid in valid_q_answers]
    labeled_answers = "; ".join(
        f"{qid}: {valid_q_answers[qid]}"
        for qid in valid_q_ids
        if qid in valid_q_answers
    )

    candidates: list[str] = []
    if base_titles and labeled_answers:
        candidates.append(f"{base_titles}; {labeled_answers}")
    if base_titles and len(answers_only) == 1:
        candidates.append(f"{base_titles}; {answers_only[0]}")
    if base_titles and not answers_only:
        candidates.append(base_titles)
    if not base_titles and len(answers_only) == 1:
        candidates.append(answers_only[0])
    if not base_titles and labeled_answers:
        candidates.append(labeled_answers)

    canonical = candidates[0] if candidates else "To be confirmed"
    normalized_candidates = {" ".join(c.split()) for c in candidates}
    return supplied_norm in normalized_candidates, canonical


def _compute_revalidated_unresolved_categories(
    confirmed: list[Finding],
    unclear: list[Finding],
    missing: list[Finding],
    questions: list[ClarificationQuestion],
    valid_confirmed_q_ids: set[str],
) -> tuple[list[str], int, int]:
    """
    Deterministically compute settled vs. unresolved decision categories across the
    backend's fixed 9 checklist categories. Never trusts client-supplied counts.
    Returns (unresolved_category_labels, resolved_category_count, open_question_count).
    """
    unresolved_labels: list[str] = []
    resolved_count = 0

    def finding_is_settled(f: Finding) -> bool:
        if f.resolved_by_user:
            return True
        linked = [
            q for q in questions if f.id in q.finding_ids or f.related_question_id == q.id
        ]
        return bool(linked) and all(q.id in valid_confirmed_q_ids for q in linked)

    for cat in ALL_CATEGORIES:
        cat_conf = [f for f in confirmed if f.category == cat]
        cat_unclear = [f for f in unclear if f.category == cat]
        cat_missing = [f for f in missing if f.category == cat]
        cat_qs = [q for q in questions if q.category == cat]

        all_unclear_ok = all(finding_is_settled(f) for f in cat_unclear)
        all_missing_ok = all(finding_is_settled(f) for f in cat_missing)
        all_qs_ok = all(q.id in valid_confirmed_q_ids for q in cat_qs)
        has_any_settled = (
            len(cat_conf) > 0
            or any(finding_is_settled(f) for f in cat_unclear)
            or any(finding_is_settled(f) for f in cat_missing)
            or any(q.id in valid_confirmed_q_ids for q in cat_qs)
        )

        if has_any_settled and all_unclear_ok and all_missing_ok and all_qs_ok:
            resolved_count += 1
        else:
            unresolved_labels.append(CATEGORY_LABELS[cat])

    open_q_count = sum(1 for q in questions if q.id not in valid_confirmed_q_ids)
    return unresolved_labels, resolved_count, open_q_count


def revalidate_export_payload(
    payload: BriefExportRequest,
) -> tuple[BriefExportRequest, list[str]]:
    """
    Server-side trust boundary for PDF export:
    - Re-verifies every client-supplied Confirmed finding against `original_request`
      (quotes, offsets, vague wording, claim support, and internal contradictions).
    - Independently re-evaluates every ClarificationQuestion via `clarify.py` instead
      of trusting client-supplied `resolved` / `decision_confirmed` flags.
    - Always calculates `resolved_count` and `total_count` on the backend across the
      9 defined categories (never accepting client-supplied summary counts).
    - Ensures BriefFields, Unclear/Missing user-resolution badges, and Deliverables
      cannot display unverified or tampered text as client-confirmed facts.
    """
    raw_text = payload.original_request
    vague_hits, _ = detect_vague_terms(raw_text)
    vague_phrases_lower = {h.phrase.lower() for h in vague_hits}

    revalidated_confirmed: list[Finding] = []
    revalidated_unclear: list[Finding] = []
    downgraded_notes: list[str] = []

    for item in payload.confirmed:
        finding = item.model_copy(deep=True)
        quote_str = finding.evidence.quote if finding.evidence else ""
        fresh_span = verify_quote(raw_text, quote_str)
        if fresh_span is None:
            finding.status = "unclear"
            finding.downgraded = True
            finding.evidence = None
            finding.resolved_by_user = False
            finding.user_answer = None
            finding.reason = (
                "PDF revalidation: supplied quote could not be verified in the original client request."
            )
            revalidated_unclear.append(finding)
            downgraded_notes.append(
                f"{finding.id} ({finding.title}): quote missing from original request."
            )
            continue

        # Always overwrite client-supplied offsets/flags with freshly calculated values
        finding.evidence = fresh_span

        quote_lower = fresh_span.quote.strip().lower()
        is_purely_vague = quote_lower in vague_phrases_lower
        contains_vague_in_subjective_cat = finding.category in (
            "deadline",
            "design_direction",
            "constraints",
        ) and any(
            _spans_overlap(fresh_span.start, fresh_span.end, vt.start, vt.end)
            for vt in vague_hits
        )

        if is_purely_vague or contains_vague_in_subjective_cat:
            finding.status = "unclear"
            finding.downgraded = True
            finding.resolved_by_user = False
            finding.user_answer = None
            fresh_span.claim_supported = False
            fresh_span.support_reason = "PDF revalidation: relies on vague wording."
            finding.reason = (
                "PDF revalidation: relies on vague wording requiring clarification."
            )
            revalidated_unclear.append(finding)
            downgraded_notes.append(
                f"{finding.id} ({finding.title}): quote relies on vague wording."
            )
            continue

        synthetic_item = LLMExtractionItem(
            category=finding.category,
            title=finding.title[:120] or "Requirement",
            description=(
                finding.description[:400] or finding.title[:400] or "Requirement"
            ),
            status="confirmed",
            evidence_quote=fresh_span.quote[:500],
        )
        supported, support_reason = verify_claim_support(
            synthetic_item, fresh_span.quote
        )
        if not supported:
            finding.status = "unclear"
            finding.downgraded = True
            finding.resolved_by_user = False
            finding.user_answer = None
            fresh_span.claim_supported = False
            fresh_span.support_reason = support_reason
            finding.reason = (
                support_reason
                or "PDF revalidation: quoted wording does not establish this claim."
            )
            revalidated_unclear.append(finding)
            downgraded_notes.append(
                f"{finding.id} ({finding.title}): {finding.reason}"
            )
            continue

        fresh_span.claim_supported = True
        finding.status = "confirmed"
        finding.downgraded = False
        revalidated_confirmed.append(finding)

    # Check internal contradictions across remaining Confirmed items
    revalidated_confirmed, contradicted_items, contradiction_count = (
        _flag_internal_contradictions(revalidated_confirmed)
    )
    if contradiction_count > 0:
        for c_item in contradicted_items:
            c_item.resolved_by_user = False
            c_item.user_answer = None
        revalidated_unclear.extend(contradicted_items)
        downgraded_notes.append(
            f"{contradiction_count} conflicting Confirmed item(s) downgraded during PDF revalidation."
        )

    # Revalidate quotes on supplied Unclear items so fake quotes never appear
    for u_item in payload.unclear:
        u_copy = u_item.model_copy(deep=True)
        if u_copy.evidence and u_copy.evidence.quote:
            u_span = verify_quote(raw_text, u_copy.evidence.quote)
            if u_span is None:
                u_copy.evidence = None
                u_copy.reason = (
                    u_copy.reason
                    or "Supplied quote could not be verified against original request."
                )
            else:
                u_copy.evidence = u_span
        revalidated_unclear.append(u_copy)

    revalidated_missing = [m.model_copy(deep=True) for m in payload.missing]

    # Independently revalidate every ClarificationQuestion
    (
        revalidated_questions,
        valid_confirmed_q_ids,
        valid_q_answers,
        q_notes,
    ) = _revalidate_questions(payload.questions, revalidated_confirmed)
    downgraded_notes.extend(q_notes)

    # Revalidate `resolved_by_user` on Unclear and Missing items against verified questions
    for gap_item in revalidated_unclear + revalidated_missing:
        if not gap_item.resolved_by_user:
            continue
        linked_qs = [
            q
            for q in revalidated_questions
            if gap_item.id in q.finding_ids
            or gap_item.related_question_id == q.id
        ]
        is_validly_resolved = bool(linked_qs) and all(
            q.id in valid_confirmed_q_ids for q in linked_qs
        )
        if not is_validly_resolved:
            gap_item.resolved_by_user = False
            gap_item.user_answer = None
            downgraded_notes.append(
                f"{gap_item.id} ({gap_item.title}): user-confirmed flag rejected without valid clarification answer."
            )

    valid_confirmed_ids = {f.id for f in revalidated_confirmed}

    unresolved_labels, settled_cat_count, open_q_count = (
        _compute_revalidated_unresolved_categories(
            revalidated_confirmed,
            revalidated_unclear,
            revalidated_missing,
            revalidated_questions,
            valid_confirmed_q_ids,
        )
    )

    # Sanitize brief fields against revalidated Confirmed IDs & revalidated Questions
    sanitized_brief: list[BriefField] = []
    for field in payload.brief_fields:
        f_copy = field.model_copy(deep=True)

        if f_copy.edited_by_user:
            # Preserve user proposal text, never allowing it to pose as a client quote
            f_copy.source_finding_ids = []
            f_copy.answered_by_question_id = None
            sanitized_brief.append(f_copy)
            continue

        if f_copy.key == "unresolved_decisions":
            f_copy.value = (
                ", ".join(unresolved_labels)
                if unresolved_labels
                else f"None — all {len(ALL_CATEGORIES)} decision categories resolved"
            )
            f_copy.is_confirmed = len(unresolved_labels) == 0
            f_copy.client_hint = (
                f"{open_q_count} open clarification question(s)"
                if open_q_count > 0
                else None
            )
            sanitized_brief.append(f_copy)
            continue

        surviving_ids = [
            fid for fid in f_copy.source_finding_ids if fid in valid_confirmed_ids
        ]
        surviving_objs = [f for f in revalidated_confirmed if f.id in surviving_ids]

        candidate_q_ids: list[str] = []
        for qid in f_copy.asked_in_question_ids:
            if qid in valid_confirmed_q_ids and qid not in candidate_q_ids:
                candidate_q_ids.append(qid)
        if (
            f_copy.answered_by_question_id
            and f_copy.answered_by_question_id in valid_confirmed_q_ids
            and f_copy.answered_by_question_id not in candidate_q_ids
        ):
            candidate_q_ids.append(f_copy.answered_by_question_id)

        if f_copy.answered_by_question_id:
            if f_copy.answered_by_question_id in valid_confirmed_q_ids:
                grounded, canonical = _value_matches_verified_sources(
                    f_copy.value,
                    surviving_objs,
                    candidate_q_ids,
                    valid_q_answers,
                    f_copy.key,
                )
                f_copy.source_finding_ids = surviving_ids
                if not grounded:
                    f_copy.value = canonical
                    downgraded_notes.append(
                        f"Brief field '{f_copy.label}' text did not match verified clarification/evidence and was reset."
                    )
                sanitized_brief.append(f_copy)
                continue

            # Supplied answered_by_question_id failed validation
            if candidate_q_ids or surviving_objs:
                _, canonical = _value_matches_verified_sources(
                    "",
                    surviving_objs,
                    candidate_q_ids,
                    valid_q_answers,
                    f_copy.key,
                )
                f_copy.value = canonical
                f_copy.is_confirmed = True
                f_copy.source_finding_ids = surviving_ids
                f_copy.answered_by_question_id = (
                    candidate_q_ids[-1] if candidate_q_ids else None
                )
            else:
                f_copy.value = "To be confirmed"
                f_copy.is_confirmed = False
                f_copy.source_finding_ids = []
                f_copy.answered_by_question_id = None
                downgraded_notes.append(
                    f"Brief field '{f_copy.label}' reverted to To be confirmed (clarification {field.answered_by_question_id} failed validation)."
                )
            sanitized_brief.append(f_copy)
            continue

        if f_copy.is_confirmed:
            if surviving_ids:
                f_copy.source_finding_ids = surviving_ids
                grounded, canonical = _value_matches_verified_sources(
                    f_copy.value,
                    surviving_objs,
                    [],
                    valid_q_answers,
                    f_copy.key,
                )
                if not grounded:
                    f_copy.value = canonical
                    downgraded_notes.append(
                        f"Brief field '{f_copy.label}' text was reset to match verified client findings."
                    )
            else:
                f_copy.value = "To be confirmed"
                f_copy.is_confirmed = False
                f_copy.source_finding_ids = []
                downgraded_notes.append(
                    f"Brief field '{f_copy.label}' reverted to To be confirmed (no verified evidence)."
                )

        sanitized_brief.append(f_copy)

    # Sanitize deliverables against revalidated Confirmed IDs & revalidated Questions
    sanitized_deliverables: list[DeliverableItem] = []
    for d in payload.deliverables:
        d_copy = d.model_copy(deep=True)
        if d_copy.quote:
            d_span = verify_quote(raw_text, d_copy.quote)
            d_copy.quote = d_span.quote if d_span else None

        if d_copy.is_confirmed and d_copy.finding_id:
            linked_q_confirmed = any(
                d_copy.finding_id in q.finding_ids and q.id in valid_confirmed_q_ids
                for q in revalidated_questions
            )
            if (
                d_copy.finding_id not in valid_confirmed_ids
                and not linked_q_confirmed
            ):
                d_copy.is_confirmed = False
                d_copy.completed = False
        sanitized_deliverables.append(d_copy)

    # Always calculate summary counts exclusively on the backend across the 9 categories
    backend_total_count = len(ALL_CATEGORIES)
    backend_resolved_count = min(settled_cat_count, backend_total_count)

    sanitized_payload = payload.model_copy(
        update={
            "confirmed": revalidated_confirmed,
            "unclear": revalidated_unclear,
            "missing": revalidated_missing,
            "questions": revalidated_questions,
            "brief_fields": sanitized_brief,
            "deliverables": sanitized_deliverables,
            "resolved_count": backend_resolved_count,
            "total_count": backend_total_count,
        }
    )
    return sanitized_payload, list(dict.fromkeys(downgraded_notes))


def generate_brief_pdf(raw_payload: BriefExportRequest) -> bytes:
    """Build a structured, multi-page PDF project brief after server-side evidence revalidation."""
    payload, downgraded_notes = revalidate_export_payload(raw_payload)

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=20 * mm,
        title="BriefReady Project Brief (Draft)",
        author="BriefReady",
    )

    styles = getSampleStyleSheet()
    style_title = ParagraphStyle(
        "BRTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=18,
        leading=22,
        textColor=CREAM,
        spaceAfter=3,
    )
    style_subtitle = ParagraphStyle(
        "BRSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=MUTED_ROSE,
    )
    style_h2 = ParagraphStyle(
        "BRHeading2",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11.5,
        leading=15,
        textColor=PLUM,
        spaceBefore=10,
        spaceAfter=5,
        keepWithNext=True,
    )
    style_body = ParagraphStyle(
        "BRBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=CHARCOAL,
    )
    style_bold = ParagraphStyle(
        "BRBold",
        parent=style_body,
        fontName="Helvetica-Bold",
        textColor=PLUM,
    )
    style_muted = ParagraphStyle(
        "BRMuted",
        parent=style_body,
        fontName="Helvetica-Oblique",
        textColor=UMBER,
    )
    style_th = ParagraphStyle(
        "BRTH",
        parent=style_body,
        fontName="Helvetica-Bold",
        fontSize=8.5,
        textColor=CREAM,
    )

    story: list = []
    usable_width = A4[0] - 36 * mm

    # 1. Header Banner
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    version_tag = f" | Version: {payload.version_label}" if payload.version_label else ""
    banner_data = [
        [Paragraph("BriefReady — Project Brief (Draft)", style_title)],
        [
            Paragraph(
                _safe_text(
                    f"Generated {generated_at}{version_tag} | {payload.mode_label} | "
                    f"{payload.resolved_count} of {payload.total_count} decision categories settled"
                ),
                style_subtitle,
            )
        ],
    ]
    banner_table = Table(banner_data, colWidths=[usable_width])
    banner_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PLUM),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 10),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
                ("TOPPADDING", (0, 1), (-1, 1), 0),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 10),
                ("LINEBELOW", (0, -1), (-1, -1), 2.5, TERRACOTTA),
            ]
        )
    )
    story.append(banner_table)
    story.append(Spacer(1, 8))

    # Optional PDF Server Revalidation Alert
    if downgraded_notes:
        notice_lines = [
            "<b>Server Evidence Revalidation Notice:</b> The following item(s) failed backend "
            "quote, claim, or clarification verification during PDF export and were downgraded to Unclear / To be confirmed:"
        ]
        for note in downgraded_notes:
            notice_lines.append(f"&bull; {_safe_text(note)}")
        notice_box = Table(
            [[Paragraph("<br/>".join(notice_lines), style_body)]],
            colWidths=[usable_width],
        )
        notice_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8E4DC")),
                    ("BOX", (0, 0), (-1, -1), 0.75, TERRACOTTA),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        story.append(notice_box)
        story.append(Spacer(1, 6))

    # 2. Original Client Request
    story.append(Paragraph("1. Original Client Request (Source of Truth)", style_h2))
    req_box = Table(
        [[Paragraph(_safe_text(payload.original_request), style_body)]],
        colWidths=[usable_width],
    )
    req_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PARCHMENT),
                ("BOX", (0, 0), (-1, -1), 0.75, BORDER_WARM),
                ("LINEBEFORE", (0, 0), (0, -1), 2.5, TERRACOTTA),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(req_box)
    story.append(Spacer(1, 6))

    # 3. Project Brief Summary Table
    story.append(Paragraph("2. Project Brief Summary", style_h2))
    brief_rows = [
        [
            Paragraph("Section", style_th),
            Paragraph("Value", style_th),
            Paragraph("Verification / Provenance", style_th),
        ]
    ]
    for f in payload.brief_fields:
        val_text = f.value.strip() if f.value.strip() else "To be confirmed"
        is_tbc = val_text.lower() == "to be confirmed" or (
            not f.is_confirmed and not f.edited_by_user and not f.answered_by_question_id
        )
        val_style = style_muted if is_tbc else style_body

        if f.edited_by_user:
            src = "User-edited proposal (not client-verified quote)"
        elif f.answered_by_question_id:
            src = f"Confirmed via clarification ({f.answered_by_question_id})"
        elif f.is_confirmed and f.source_finding_ids:
            src = f"Confirmed from client ({', '.join(f.source_finding_ids)})"
        elif f.asked_in_question_ids:
            src = f"Unresolved — To be confirmed (Asked in {', '.join(f.asked_in_question_ids)})"
        else:
            src = "Unresolved — To be confirmed"

        hint_html = (
            f"<br/><i>Note: {_safe_text(f.client_hint)}</i>"
            if f.client_hint and not f.edited_by_user and not f.answered_by_question_id
            else ""
        )
        brief_rows.append(
            [
                Paragraph(_safe_text(f.label), style_bold),
                Paragraph(f"{_safe_text(val_text)}{hint_html}", val_style),
                Paragraph(_safe_text(src), style_body),
            ]
        )

    brief_table = Table(
        brief_rows,
        colWidths=[usable_width * 0.26, usable_width * 0.45, usable_width * 0.29],
        repeatRows=1,
    )
    brief_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PLUM),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(brief_table)
    story.append(Spacer(1, 6))

    # 4. Confirmed Requirements & Evidence References
    story.append(Paragraph("3. Confirmed Requirements &amp; Verbatim Evidence", style_h2))
    if not payload.confirmed:
        story.append(
            Paragraph(
                "No requirements met strict verbatim quote + claim-support verification.",
                style_muted,
            )
        )
    else:
        conf_rows = [
            [
                Paragraph("ID", style_th),
                Paragraph("Confirmed Requirement", style_th),
                Paragraph("Category", style_th),
                Paragraph("Verified Evidence Quote", style_th),
            ]
        ]
        for c in payload.confirmed:
            quote_str = (
                f'"{c.evidence.quote}" (chars {c.evidence.start}-{c.evidence.end})'
                if c.evidence
                else "Verified"
            )
            conf_rows.append(
                [
                    Paragraph(_safe_text(c.id), style_bold),
                    Paragraph(
                        f"<b>{_safe_text(c.title)}</b><br/>{_safe_text(c.description)}",
                        style_body,
                    ),
                    Paragraph(_safe_text(c.category_label), style_body),
                    Paragraph(_safe_text(quote_str), style_muted),
                ]
            )
        conf_table = Table(
            conf_rows,
            colWidths=[
                usable_width * 0.09,
                usable_width * 0.37,
                usable_width * 0.17,
                usable_width * 0.37,
            ],
            repeatRows=1,
        )
        conf_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), PLUM),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(conf_table)

    # 5. Unclear Items & Missing Decisions
    story.append(Paragraph("4. Unclear Wording &amp; Missing Decisions", style_h2))
    gap_items = payload.unclear + payload.missing
    if not gap_items:
        story.append(Paragraph("No unclear or missing items remaining.", style_muted))
    else:
        gap_rows = [
            [
                Paragraph("ID", style_th),
                Paragraph("Status", style_th),
                Paragraph("Finding &amp; Reason", style_th),
                Paragraph("Category", style_th),
            ]
        ]
        for g in gap_items:
            status_lbl = (
                "Confirmed via clarification"
                if g.resolved_by_user
                else (
                    "Unclear (downgraded)"
                    if g.downgraded
                    else ("Unclear" if g.status == "unclear" else "Missing")
                )
            )
            detail_parts = [f"<b>{_safe_text(g.title)}</b>"]
            if g.evidence and g.evidence.quote:
                detail_parts.append(f'Quote: "{_safe_text(g.evidence.quote)}"')
            if g.reason:
                detail_parts.append(f"Reason: {_safe_text(g.reason)}")
            elif g.description:
                detail_parts.append(_safe_text(g.description))
            if g.resolved_by_user and g.user_answer:
                detail_parts.append(
                    f"<b>Approved answer:</b> {_safe_text(g.user_answer)}"
                )

            gap_rows.append(
                [
                    Paragraph(_safe_text(g.id), style_bold),
                    Paragraph(_safe_text(status_lbl), style_body),
                    Paragraph("<br/>".join(detail_parts), style_body),
                    Paragraph(_safe_text(g.category_label), style_body),
                ]
            )
        gap_table = Table(
            gap_rows,
            colWidths=[
                usable_width * 0.09,
                usable_width * 0.18,
                usable_width * 0.55,
                usable_width * 0.18,
            ],
            repeatRows=1,
        )
        gap_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), UMBER),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(gap_table)

    # 6. Clarification Outcomes & Open Questions
    story.append(Paragraph("5. Clarification Outcomes &amp; Client Questions", style_h2))
    if not payload.questions:
        story.append(Paragraph("No clarification questions recorded.", style_muted))
    else:
        q_rows = [
            [
                Paragraph("ID", style_th),
                Paragraph("Priority", style_th),
                Paragraph("Question", style_th),
                Paragraph("Outcome / Answer", style_th),
            ]
        ]
        for q in payload.questions:
            if q.resolved or q.clarification_status == "decision_confirmed":
                outcome = f"Confirmed: {q.answer}"
                out_style = style_bold
            elif q.answer.strip():
                outcome = f"Unresolved note: {q.answer} (To be confirmed)"
                out_style = style_muted
            else:
                outcome = "Awaiting client answer (To be confirmed)"
                out_style = style_muted

            q_rows.append(
                [
                    Paragraph(_safe_text(q.id), style_bold),
                    Paragraph(_safe_text(q.priority.upper()), style_body),
                    Paragraph(_safe_text(q.question), style_body),
                    Paragraph(_safe_text(outcome), out_style),
                ]
            )
        q_table = Table(
            q_rows,
            colWidths=[
                usable_width * 0.09,
                usable_width * 0.12,
                usable_width * 0.45,
                usable_width * 0.34,
            ],
            repeatRows=1,
        )
        q_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), PLUM),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(q_table)

    # 7. Deliverables Checklist
    story.append(Paragraph("6. Deliverables Checklist", style_h2))
    if not payload.deliverables:
        story.append(Paragraph("No deliverables recorded yet.", style_muted))
    else:
        d_rows = [
            [
                Paragraph("Status", style_th),
                Paragraph("Deliverable", style_th),
                Paragraph("Ref", style_th),
            ]
        ]
        for d in payload.deliverables:
            if not d.is_confirmed:
                status_text = "To be confirmed"
                row_style = style_muted
            elif d.finding_id is None:
                status_text = (
                    "[x] User-added (Completed)"
                    if d.completed
                    else "[ ] User-added (Pending)"
                )
                row_style = style_bold if d.completed else style_body
            elif d.completed:
                status_text = "[x] Completed"
                row_style = style_bold
            else:
                status_text = "[ ] Confirmed (Pending)"
                row_style = style_body

            d_rows.append(
                [
                    Paragraph(_safe_text(status_text), row_style),
                    Paragraph(_safe_text(d.text), style_body),
                    Paragraph(_safe_text(d.finding_id or "Custom"), style_body),
                ]
            )
        d_table = Table(
            d_rows,
            colWidths=[usable_width * 0.27, usable_width * 0.60, usable_width * 0.13],
            repeatRows=1,
        )
        d_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), TERRACOTTA),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(d_table)

    doc.build(story, canvasmaker=NumberedCanvas)
    return buffer.getvalue()