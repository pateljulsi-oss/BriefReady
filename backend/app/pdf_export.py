from datetime import datetime, timezone
from io import BytesIO
import re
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

from app.clarify import (
    MONTH_INDEX,
    evaluate_clarification_answer,
    is_real_calendar_date,
)
from app.evidence import (
    _flag_internal_contradictions,
    _spans_overlap,
    verify_claim_support,
    verify_quote,
)
from app.schemas import (
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    ApprovalStatus,
    BriefExportRequest,
    BriefField,
    ChangeRequestExportRequest,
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

APPROVAL_STATUS_DISPLAY: dict[ApprovalStatus, str] = {
    "draft": "Draft",
    "awaiting_client_approval": "Awaiting Client Approval",
    "approved": "Approved (Manual Freelancer Record)",
    "rejected": "Rejected",
    "revision_requested": "Revision Requested",
}

_DEADLINE_YEAR_FIRST = re.compile(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$")
_DEADLINE_MDY = re.compile(
    r"^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    r"\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,\s*|\s+)(\d{4})$",
    flags=re.IGNORECASE,
)
_DEADLINE_DMY = re.compile(
    r"^(\d{1,2})(?:st|nd|rd|th)?\s+"
    r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    r"(?:\s*,\s*|\s+)(\d{4})$",
    flags=re.IGNORECASE,
)
_XML_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_LONG_UNBROKEN_TOKEN = re.compile(r"\S{65,}")


class NumberedCanvas(canvas.Canvas):
    """Two-pass canvas adding crisp 'Page X of Y' footers on every page."""

    footer_label = (
        "BriefReady — Evidence-Based Project Brief (Draft for Client & Developer Review)"
    )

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
        self.drawString(18 * mm, 9.5 * mm, self.footer_label)
        self.drawRightString(
            page_width - 18 * mm,
            9.5 * mm,
            f"Page {self._pageNumber} of {page_count}",
        )
        self.restoreState()


class ChangeRequestCanvas(NumberedCanvas):
    """Footer variant for Scope Change Request PDF exports."""

    footer_label = (
        "BriefReady — Scope Change Request (Generated for Review; Not Automatically Client-Approved)"
    )


def _wrap_long_tokens(text: str, width: int = 60) -> str:
    def _split_match(match: re.Match[str]) -> str:
        tok = match.group(0)
        return " ".join(tok[i : i + width] for i in range(0, len(tok), width))

    return _LONG_UNBROKEN_TOKEN.sub(_split_match, text)


def _safe_text(value: str | None, max_chars: int | None = None) -> str:
    """
    Strip XML-illegal control characters, wrap extreme unbroken tokens, coerce
    characters safely for ReportLab Helvetica, and escape XML entities.
    """
    if not value:
        return ""
    cleaned = _XML_CONTROL_CHARS.sub("", value)
    if max_chars is not None and len(cleaned) > max_chars:
        cleaned = f"{cleaned[:max_chars].rstrip()}... [truncated for PDF layout]"
    wrapped = _wrap_long_tokens(cleaned)
    latin_safe = wrapped.encode("cp1252", errors="replace").decode("cp1252")
    return escape(latin_safe).replace("\n", "<br/>")


def _chunk_text_for_table_rows(text: str, chunk_size: int = 750) -> list[str]:
    """
    Split long prose into bounded multi-row chunks so ReportLab tables can break
    cleanly across pages without hitting single-cell LayoutError.
    """
    if not text.strip():
        return [text]

    chunks: list[str] = []
    for paragraph in text.split("\n"):
        if len(paragraph) <= chunk_size:
            chunks.append(paragraph)
            continue

        remaining = paragraph
        while len(remaining) > chunk_size:
            split_idx = remaining.rfind(" ", 0, chunk_size)
            if split_idx <= chunk_size // 3:
                split_idx = chunk_size
            chunks.append(remaining[:split_idx].rstrip())
            remaining = remaining[split_idx:].lstrip()
        if remaining:
            chunks.append(remaining)

    return chunks or [text]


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
    - Re-verifies every client-supplied Confirmed finding against `original_request`.
    - Independently re-evaluates every ClarificationQuestion via `clarify.py`.
    - Always calculates `resolved_count` and `total_count` on the backend across the 9 categories.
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

    (
        revalidated_questions,
        valid_confirmed_q_ids,
        valid_q_answers,
        q_notes,
    ) = _revalidate_questions(payload.questions, revalidated_confirmed)
    downgraded_notes.extend(q_notes)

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

    sanitized_brief: list[BriefField] = []
    for field in payload.brief_fields:
        f_copy = field.model_copy(deep=True)

        if f_copy.edited_by_user:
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

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    version_tag = f" | Version: {payload.version_label}" if payload.version_label else ""
    banner_data = [
        [Paragraph("BriefReady — Project Brief (Draft)", style_title)],
        [
            Paragraph(
                _safe_text(
                    f"Generated {generated_at}{version_tag} | {payload.mode_label} | "
                    f"{payload.resolved_count} of {payload.total_count} decision categories settled",
                    max_chars=300,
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

    if downgraded_notes:
        notice_rows = [
            [
                Paragraph(
                    "<b>Server Evidence Revalidation Notice:</b> The following item(s) failed backend "
                    "quote, claim, or clarification verification during PDF export and were downgraded to Unclear / To be confirmed:",
                    style_body,
                )
            ]
        ]
        for note in downgraded_notes[:50]:
            notice_rows.append(
                [Paragraph(f"&bull; {_safe_text(note, max_chars=400)}", style_body)]
            )
        notice_box = Table(notice_rows, colWidths=[usable_width])
        notice_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8E4DC")),
                    ("BOX", (0, 0), (-1, -1), 0.75, TERRACOTTA),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, 0), 7),
                    ("BOTTOMPADDING", (0, -1), (-1, -1), 7),
                    ("TOPPADDING", (0, 1), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -2), 2),
                ]
            )
        )
        story.append(notice_box)
        story.append(Spacer(1, 6))

    story.append(Paragraph("1. Original Client Request (Source of Truth)", style_h2))
    req_chunks = _chunk_text_for_table_rows(payload.original_request, chunk_size=750)
    req_rows = [
        [Paragraph(_safe_text(chunk) or "&nbsp;", style_body)] for chunk in req_chunks
    ]
    req_box = Table(req_rows, colWidths=[usable_width])
    req_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PARCHMENT),
                ("BOX", (0, 0), (-1, -1), 0.75, BORDER_WARM),
                ("LINEBEFORE", (0, 0), (0, -1), 2.5, TERRACOTTA),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
                ("TOPPADDING", (0, 1), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -2), 2),
            ]
        )
    )
    story.append(req_box)
    story.append(Spacer(1, 6))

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
            f"<br/><i>Note: {_safe_text(f.client_hint, max_chars=400)}</i>"
            if f.client_hint and not f.edited_by_user and not f.answered_by_question_id
            else ""
        )
        brief_rows.append(
            [
                Paragraph(_safe_text(f.label, max_chars=120), style_bold),
                Paragraph(f"{_safe_text(val_text, max_chars=1800)}{hint_html}", val_style),
                Paragraph(_safe_text(src, max_chars=300), style_body),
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
                    Paragraph(_safe_text(c.id, max_chars=40), style_bold),
                    Paragraph(
                        f"<b>{_safe_text(c.title, max_chars=300)}</b><br/>{_safe_text(c.description, max_chars=1200)}",
                        style_body,
                    ),
                    Paragraph(_safe_text(c.category_label, max_chars=80), style_body),
                    Paragraph(_safe_text(quote_str, max_chars=1000), style_muted),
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
            detail_parts = [f"<b>{_safe_text(g.title, max_chars=300)}</b>"]
            if g.evidence and g.evidence.quote:
                detail_parts.append(
                    f'Quote: "{_safe_text(g.evidence.quote, max_chars=600)}"'
                )
            if g.reason:
                detail_parts.append(f"Reason: {_safe_text(g.reason, max_chars=600)}")
            elif g.description:
                detail_parts.append(_safe_text(g.description, max_chars=800))
            if g.resolved_by_user and g.user_answer:
                detail_parts.append(
                    f"<b>Approved answer:</b> {_safe_text(g.user_answer, max_chars=600)}"
                )

            gap_rows.append(
                [
                    Paragraph(_safe_text(g.id, max_chars=40), style_bold),
                    Paragraph(_safe_text(status_lbl, max_chars=80), style_body),
                    Paragraph("<br/>".join(detail_parts), style_body),
                    Paragraph(_safe_text(g.category_label, max_chars=80), style_body),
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
                    Paragraph(_safe_text(q.id, max_chars=40), style_bold),
                    Paragraph(_safe_text(q.priority.upper(), max_chars=20), style_body),
                    Paragraph(_safe_text(q.question, max_chars=900), style_body),
                    Paragraph(_safe_text(outcome, max_chars=1200), out_style),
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
                    Paragraph(_safe_text(status_text, max_chars=80), row_style),
                    Paragraph(_safe_text(d.text, max_chars=900), style_body),
                    Paragraph(_safe_text(d.finding_id or "Custom", max_chars=40), style_body),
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


# --- Scope Change Request PDF Export ---


def _format_decimal_for_pdf(amount: float, keep_fraction_cents: bool = True) -> str:
    minor = round(amount * 100)
    if minor % 100 == 0:
        return f"{minor // 100:,}"
    if keep_fraction_cents:
        return f"{minor / 100:,.2f}"
    return f"{round(minor / 100, 2):,g}"


def _format_currency_for_pdf(amount: float, currency: str) -> str:
    clean_cur = currency.strip()
    num_str = _format_decimal_for_pdf(amount, keep_fraction_cents=True)
    if not clean_cur:
        return f"{num_str} (currency not specified)"
    if clean_cur in ("₹", "$", "€", "£"):
        return f"{clean_cur}{num_str}"
    return f"{clean_cur} {num_str}"


def _validate_manual_deadline_value(raw_value: str, field_label: str) -> str:
    cleaned = " ".join(raw_value.strip().split())
    if not cleaned or cleaned.lower() == "not provided":
        return "Not provided"

    m_yf = _DEADLINE_YEAR_FIRST.fullmatch(cleaned)
    if m_yf:
        y, mo, d = int(m_yf.group(1)), int(m_yf.group(2)), int(m_yf.group(3))
        if not is_real_calendar_date(y, mo, d):
            raise ValueError(f'{field_label} ("{cleaned}") is not a valid calendar date.')
        return cleaned

    m_mdy = _DEADLINE_MDY.fullmatch(cleaned)
    if m_mdy:
        mo = MONTH_INDEX.get(m_mdy.group(1).lower())
        d = int(m_mdy.group(2))
        y = int(m_mdy.group(3))
        if not mo or not is_real_calendar_date(y, mo, d):
            raise ValueError(f'{field_label} ("{cleaned}") is not a valid calendar date.')
        return cleaned

    m_dmy = _DEADLINE_DMY.fullmatch(cleaned)
    if m_dmy:
        d = int(m_dmy.group(1))
        mo = MONTH_INDEX.get(m_dmy.group(2).lower())
        y = int(m_dmy.group(3))
        if not mo or not is_real_calendar_date(y, mo, d):
            raise ValueError(f'{field_label} ("{cleaned}") is not a valid calendar date.')
        return cleaned

    raise ValueError(
        f'{field_label} ("{cleaned}") must be a valid calendar date (e.g., May 10, 2027 or 2027-05-10).'
    )


def revalidate_change_request_payload(
    raw_payload: ChangeRequestExportRequest,
) -> ChangeRequestExportRequest:
    """
    Deterministically validate exact source-offset evidence for every accepted change,
    validate manual calendar deadlines, enforce impact calculation provenance,
    and enforce non-auto-approval notices.
    Raises ValueError if any accepted change evidence or deadline is invalid.
    """
    payload = raw_payload.model_copy(deep=True)
    currency = payload.currency.strip()

    for ch in payload.accepted_changes:
        if ch.review_status != "accepted":
            raise ValueError(
                f"Change {ch.id} has review_status '{ch.review_status}'; only accepted changes may be exported."
            )
        if ch.change_type == "needs_review":
            raise ValueError(
                f"Change {ch.id} is marked needs_review and cannot enter accepted scope."
            )
        if not ch.evidence_quote.strip():
            raise ValueError(f"Change {ch.id} has an empty evidence quote.")
        if ch.evidence_start < 0 or ch.evidence_start >= ch.evidence_end:
            raise ValueError(f"Change {ch.id} has invalid evidence offsets.")
        if ch.evidence_end > len(ch.source_message):
            raise ValueError(
                f"Change {ch.id} offsets ({ch.evidence_start}-{ch.evidence_end}) exceed source_message length."
            )
        if ch.source_message[ch.evidence_start : ch.evidence_end] != ch.evidence_quote:
            raise ValueError(
                f"Change {ch.id} evidence_quote does not exactly match source_message at [{ch.evidence_start}:{ch.evidence_end}]."
            )

    payload.original_deadline = _validate_manual_deadline_value(
        payload.original_deadline, "original_deadline"
    )
    payload.revised_deadline = _validate_manual_deadline_value(
        payload.revised_deadline, "revised_deadline"
    )

    if payload.approval_date and payload.approval_date.strip():
        date_str = payload.approval_date.strip()
        try:
            datetime.strptime(date_str, "%Y-%m-%d")
        except ValueError as exc:
            raise ValueError(
                "approval_date must be a valid calendar date in YYYY-MM-DD format."
            ) from exc
        payload.approval_date = date_str

    if payload.original_budget_amount is not None:
        payload.original_budget.formatted_value = _format_currency_for_pdf(
            payload.original_budget_amount, currency
        )
        payload.original_budget.source = "user_entered"
        payload.original_budget.source_label = "Entered by freelancer"
    else:
        payload.original_budget.formatted_value = "Not provided"
        payload.original_budget.source = "not_provided"
        payload.original_budget.source_label = "Not provided"

    if payload.additional_cost_amount is not None:
        payload.additional_cost.formatted_value = _format_currency_for_pdf(
            payload.additional_cost_amount, currency
        )
        payload.additional_cost.source = "user_entered"
        payload.additional_cost.source_label = "Entered by freelancer"
    else:
        payload.additional_cost.formatted_value = "Not provided"
        payload.additional_cost.source = "not_provided"
        payload.additional_cost.source_label = "Not provided"

    if (
        payload.original_budget_amount is not None
        and payload.additional_cost_amount is not None
    ):
        revised_cents = round(payload.original_budget_amount * 100) + round(
            payload.additional_cost_amount * 100
        )
        payload.revised_budget.formatted_value = _format_currency_for_pdf(
            revised_cents / 100, currency
        )
        payload.revised_budget.source = "system_calculated"
        payload.revised_budget.source_label = "System-calculated (Original + Additional)"
    else:
        payload.revised_budget.formatted_value = "Not provided"
        payload.revised_budget.source = "not_provided"
        payload.revised_budget.source_label = (
            "Not provided (requires both original budget and additional cost)"
        )

    combined_effort_text = (
        f"{payload.original_effort.formatted_value} {payload.additional_effort.formatted_value}"
    ).lower()
    is_hours = "hour" in combined_effort_text

    def _fmt_effort(val: float) -> str:
        num_str = _format_decimal_for_pdf(val, keep_fraction_cents=False)
        if is_hours:
            unit = "hour" if val == 1 else "hours"
        else:
            unit = "working day" if val == 1 else "working days"
        return f"{num_str} {unit}"

    if payload.original_effort_amount is not None:
        payload.original_effort.formatted_value = _fmt_effort(
            payload.original_effort_amount
        )
        payload.original_effort.source = "user_entered"
        payload.original_effort.source_label = "Entered by freelancer"
    else:
        payload.original_effort.formatted_value = "Not provided"
        payload.original_effort.source = "not_provided"
        payload.original_effort.source_label = "Not provided"

    if payload.additional_effort_amount is not None:
        payload.additional_effort.formatted_value = _fmt_effort(
            payload.additional_effort_amount
        )
        payload.additional_effort.source = "user_entered"
        payload.additional_effort.source_label = "Entered by freelancer"
    else:
        payload.additional_effort.formatted_value = "Not provided"
        payload.additional_effort.source = "not_provided"
        payload.additional_effort.source_label = "Not provided"

    if (
        payload.original_effort_amount is not None
        and payload.additional_effort_amount is not None
    ):
        revised_effort_minor = round(payload.original_effort_amount * 100) + round(
            payload.additional_effort_amount * 100
        )
        payload.revised_effort.formatted_value = _fmt_effort(
            revised_effort_minor / 100
        )
        payload.revised_effort.source = "system_calculated"
        payload.revised_effort.source_label = "System-calculated (Original + Additional)"
    else:
        payload.revised_effort.formatted_value = "Not provided"
        payload.revised_effort.source = "not_provided"
        payload.revised_effort.source_label = (
            "Not provided (requires both original effort and additional effort)"
        )

    if payload.approval_status == "approved":
        payload.approval_notice = (
            "Manually recorded as Approved by freelancer based on client confirmation "
            "(non-legally-binding record; no electronic signature)."
        )
    else:
        status_label = APPROVAL_STATUS_DISPLAY[payload.approval_status]
        payload.approval_notice = (
            f"Status: {status_label} — Generating or exporting this document "
            "does NOT constitute client approval."
        )

    return payload


def generate_change_request_pdf(raw_payload: ChangeRequestExportRequest) -> bytes:
    """Build a structured Scope Change Request PDF reusing BriefReady's ReportLab theme."""
    payload = revalidate_change_request_payload(raw_payload)

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=20 * mm,
        title="BriefReady Scope Change Request",
        author="BriefReady",
    )

    styles = getSampleStyleSheet()
    style_title = ParagraphStyle(
        "CRTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=17,
        leading=21,
        textColor=CREAM,
        spaceAfter=3,
    )
    style_subtitle = ParagraphStyle(
        "CRSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=MUTED_ROSE,
    )
    style_h2 = ParagraphStyle(
        "CRHeading2",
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
        "CRBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=CHARCOAL,
    )
    style_bold = ParagraphStyle(
        "CRBold",
        parent=style_body,
        fontName="Helvetica-Bold",
        textColor=PLUM,
    )
    style_muted = ParagraphStyle(
        "CRMuted",
        parent=style_body,
        fontName="Helvetica-Oblique",
        textColor=UMBER,
    )
    style_th = ParagraphStyle(
        "CRTH",
        parent=style_body,
        fontName="Helvetica-Bold",
        fontSize=8.5,
        textColor=CREAM,
    )

    story: list = []
    usable_width = A4[0] - 36 * mm
    status_display = APPROVAL_STATUS_DISPLAY[payload.approval_status]

    banner_data = [
        [
            Paragraph(
                _safe_text(
                    f"Scope Change Request — {payload.project_name}",
                    max_chars=220,
                ),
                style_title,
            )
        ],
        [
            Paragraph(
                _safe_text(
                    f"Revision: {payload.version_label} | Created: {payload.created_at} | "
                    f"Approval Status: {status_display}",
                    max_chars=240,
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

    notice_bg = (
        colors.HexColor("#EAF2EC")
        if payload.approval_status == "approved"
        else colors.HexColor("#F8E4DC")
    )
    notice_border = PLUM if payload.approval_status == "approved" else TERRACOTTA
    notice_table = Table(
        [
            [
                Paragraph(
                    f"<b>Client Approval Record:</b> {_safe_text(payload.approval_notice, max_chars=400)}",
                    style_body,
                )
            ]
        ],
        colWidths=[usable_width],
    )
    notice_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), notice_bg),
                ("BOX", (0, 0), (-1, -1), 0.75, notice_border),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    story.append(notice_table)
    story.append(Spacer(1, 6))

    story.append(Paragraph("1. Original Approved Scope", style_h2))
    if not payload.original_scope:
        story.append(Paragraph("Not provided", style_muted))
    else:
        orig_rows = [
            [Paragraph(f"&bull; {_safe_text(item, max_chars=800)}", style_body)]
            for item in payload.original_scope
        ]
        orig_box = Table(orig_rows, colWidths=[usable_width])
        orig_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), PARCHMENT),
                    ("BOX", (0, 0), (-1, -1), 0.75, BORDER_WARM),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, 0), 7),
                    ("BOTTOMPADDING", (0, -1), (-1, -1), 7),
                    ("TOPPADDING", (0, 1), (-1, -1), 2),
                    ("BOTTOMPADDING", (0, 0), (-1, -2), 2),
                ]
            )
        )
        story.append(orig_box)

    story.append(Paragraph("2. Newly Accepted Scope Changes (Verified Offsets)", style_h2))
    ch_rows = [
        [
            Paragraph("ID", style_th),
            Paragraph("Type", style_th),
            Paragraph("Accepted Change &amp; Exact Client Evidence", style_th),
            Paragraph("Related Baseline", style_th),
        ]
    ]
    for ch in payload.accepted_changes:
        baseline_ref = ch.related_baseline_title or "New addition"
        if ch.related_baseline_id:
            baseline_ref = f"{ch.related_baseline_id}: {baseline_ref}"
        detail = (
            f"<b>{_safe_text(ch.title, max_chars=300)}</b> ({_safe_text(ch.category_label, max_chars=80)})<br/>"
            f'<i>Quote: &ldquo;{_safe_text(ch.evidence_quote, max_chars=600)}&rdquo; '
            f"(chars {ch.evidence_start}-{ch.evidence_end})</i><br/>"
            f"Reason: {_safe_text(ch.reason, max_chars=500)}"
        )
        ch_rows.append(
            [
                Paragraph(_safe_text(ch.id, max_chars=40), style_bold),
                Paragraph(
                    _safe_text(ch.change_type.replace("_", " ").title(), max_chars=40),
                    style_body,
                ),
                Paragraph(detail, style_body),
                Paragraph(_safe_text(baseline_ref, max_chars=300), style_body),
            ]
        )
    ch_table = Table(
        ch_rows,
        colWidths=[
            usable_width * 0.09,
            usable_width * 0.16,
            usable_width * 0.53,
            usable_width * 0.22,
        ],
        repeatRows=1,
    )
    ch_table.setStyle(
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
    story.append(ch_table)

    story.append(Paragraph("3. Original vs. Revised Deliverables", style_h2))
    deliv_rows = [
        [
            Paragraph("Original Deliverables", style_th),
            Paragraph("Revised Deliverables", style_th),
        ]
    ]
    max_deliv_rows = max(
        len(payload.original_deliverables),
        len(payload.revised_deliverables),
        1,
    )
    for idx in range(max_deliv_rows):
        orig_cell = (
            Paragraph(
                f"&bull; {_safe_text(payload.original_deliverables[idx], max_chars=600)}",
                style_body,
            )
            if idx < len(payload.original_deliverables)
            else Paragraph(
                "<i>Not provided</i>" if idx == 0 else "",
                style_muted,
            )
        )
        rev_cell = (
            Paragraph(
                f"&bull; {_safe_text(payload.revised_deliverables[idx], max_chars=600)}",
                style_body,
            )
            if idx < len(payload.revised_deliverables)
            else Paragraph(
                "<i>Not provided</i>" if idx == 0 else "",
                style_muted,
            )
        )
        deliv_rows.append([orig_cell, rev_cell])

    deliv_table = Table(
        deliv_rows,
        colWidths=[usable_width * 0.5, usable_width * 0.5],
        repeatRows=1,
    )
    deliv_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), TERRACOTTA),
                ("BACKGROUND", (0, 1), (-1, -1), CREAM),
                ("LINEBEFORE", (1, 0), (1, -1), 0.5, BORDER_WARM),
                ("BOX", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                ("LINEBELOW", (0, 0), (-1, 0), 0.5, BORDER_WARM),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(deliv_table)

    story.append(
        Paragraph("4. Effort, Budget &amp; Timeline Impact (Source-Labeled)", style_h2)
    )
    impact_rows = [
        [
            Paragraph("Impact Dimension", style_th),
            Paragraph("Value", style_th),
            Paragraph("Source / Provenance", style_th),
        ]
    ]
    for m in (
        payload.original_budget,
        payload.additional_cost,
        payload.revised_budget,
        payload.original_effort,
        payload.additional_effort,
        payload.revised_effort,
    ):
        val_style = (
            style_muted
            if m.source == "not_provided"
            else (style_bold if m.source == "system_calculated" else style_body)
        )
        impact_rows.append(
            [
                Paragraph(_safe_text(m.label, max_chars=120), style_bold),
                Paragraph(_safe_text(m.formatted_value, max_chars=160), val_style),
                Paragraph(_safe_text(m.source_label, max_chars=160), style_body),
            ]
        )

    orig_dl = payload.original_deadline.strip() or "Not provided"
    rev_dl = payload.revised_deadline.strip() or "Not provided"
    impact_rows.append(
        [
            Paragraph("Original deadline", style_bold),
            Paragraph(
                _safe_text(orig_dl, max_chars=120),
                style_muted if orig_dl == "Not provided" else style_body,
            ),
            Paragraph(
                "Manual date (entered by freelancer)"
                if orig_dl != "Not provided"
                else "Not provided",
                style_body,
            ),
        ]
    )
    impact_rows.append(
        [
            Paragraph("Revised deadline", style_bold),
            Paragraph(
                _safe_text(rev_dl, max_chars=120),
                style_muted if rev_dl == "Not provided" else style_bold,
            ),
            Paragraph(
                "Manual date (entered by freelancer)"
                if rev_dl != "Not provided"
                else "Not provided",
                style_body,
            ),
        ]
    )

    impact_table = Table(
        impact_rows,
        colWidths=[usable_width * 0.28, usable_width * 0.34, usable_width * 0.38],
        repeatRows=1,
    )
    impact_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PLUM),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CREAM, PARCHMENT]),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(impact_table)

    story.append(
        Paragraph("5. Dependencies, Assumptions &amp; Open Clarifications", style_h2)
    )
    notes_rows = [
        [
            Paragraph("Additional resources / dependencies", style_bold),
            Paragraph(
                _safe_text(payload.resources_or_dependencies or "Not provided", max_chars=1800),
                style_body,
            ),
        ],
        [
            Paragraph("Notes &amp; assumptions", style_bold),
            Paragraph(
                _safe_text(payload.notes_and_assumptions or "Not provided", max_chars=1800),
                style_body,
            ),
        ],
    ]
    if not payload.items_requiring_clarification:
        notes_rows.append(
            [
                Paragraph("Items still requiring clarification", style_bold),
                Paragraph("<i>None</i>", style_muted),
            ]
        )
    else:
        for idx, item in enumerate(payload.items_requiring_clarification):
            notes_rows.append(
                [
                    Paragraph(
                        "Items still requiring clarification" if idx == 0 else "",
                        style_bold,
                    ),
                    Paragraph(
                        f"&bull; {_safe_text(item, max_chars=800)}",
                        style_body,
                    ),
                ]
            )

    notes_table = Table(
        notes_rows,
        colWidths=[usable_width * 0.32, usable_width * 0.68],
    )
    notes_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), CREAM),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(notes_table)

    story.append(Paragraph("6. Manual Client Approval Record", style_h2))
    approval_table = Table(
        [
            [
                Paragraph("Approval status", style_bold),
                Paragraph(_safe_text(status_display, max_chars=120), style_body),
            ],
            [
                Paragraph("Client decision date", style_bold),
                Paragraph(
                    _safe_text(payload.approval_date or "Not provided", max_chars=40),
                    style_body if payload.approval_date else style_muted,
                ),
            ],
            [
                Paragraph("Approval notes", style_bold),
                Paragraph(
                    _safe_text(payload.approval_notes or "Not provided", max_chars=1000),
                    style_body if payload.approval_notes else style_muted,
                ),
            ],
        ],
        colWidths=[usable_width * 0.32, usable_width * 0.68],
    )
    approval_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PARCHMENT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_WARM),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(approval_table)

    doc.build(story, canvasmaker=ChangeRequestCanvas)
    return buffer.getvalue()