from fastapi.testclient import TestClient

from app.main import _request_timestamps, app
from app.pdf_export import generate_change_request_pdf, revalidate_change_request_payload
from app.schemas import (
    ChangeRequestAcceptedChange,
    ChangeRequestExportRequest,
    ChangeRequestMetricItem,
)

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def _sample_source_message() -> str:
    return "Please add an admin dashboard and move launch to August 15, 2027."


def _sample_change_request_payload() -> ChangeRequestExportRequest:
    msg = _sample_source_message()
    quote = "add an admin dashboard"
    start = msg.index(quote)
    end = start + len(quote)
    return ChangeRequestExportRequest(
        project_name='Consulting Portal <script>alert("x")</script>',
        version_label="CR-v1",
        created_at="2026-12-14T11:30:00Z",
        original_scope=["C1: Homepage (Pages)", "C2: No online payments (Constraints)"],
        accepted_changes=[
            ChangeRequestAcceptedChange(
                id="SC1",
                change_type="added",
                title="Admin dashboard",
                category_label="Features",
                source_message=msg,
                evidence_quote=quote,
                evidence_start=start,
                evidence_end=end,
                review_status="accepted",
                related_baseline_id=None,
                related_baseline_title=None,
                reason="New feature requested by client.",
            )
        ],
        original_deliverables=["Homepage"],
        revised_deliverables=["Homepage", "Admin dashboard"],
        currency="INR",
        original_budget_amount=25000.0,
        additional_cost_amount=5000.0,
        original_effort_amount=30.0,
        additional_effort_amount=5.0,
        original_budget=ChangeRequestMetricItem(
            label="Original budget",
            formatted_value="INR 25,000",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        additional_cost=ChangeRequestMetricItem(
            label="Additional cost",
            formatted_value="INR 5,000",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        revised_budget=ChangeRequestMetricItem(
            label="Revised total budget",
            formatted_value="INR 30,000",
            source="system_calculated",
            source_label="System-calculated (Original + Additional)",
        ),
        original_effort=ChangeRequestMetricItem(
            label="Original effort",
            formatted_value="30 working days",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        additional_effort=ChangeRequestMetricItem(
            label="Additional effort",
            formatted_value="5 working days",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        revised_effort=ChangeRequestMetricItem(
            label="Revised total effort",
            formatted_value="35 working days",
            source="system_calculated",
            source_label="System-calculated (Original + Additional)",
        ),
        original_deadline="May 10, 2027",
        revised_deadline="August 15, 2027",
        resources_or_dependencies="Client provides admin email addresses.",
        notes_and_assumptions="Assumes existing hosting plan.",
        items_requiring_clarification=["Q1: Which brand colors should be used?"],
        approval_status="draft",
        approval_date=None,
        approval_notes=None,
    )


def test_generate_change_request_pdf_returns_valid_pdf_bytes_with_exact_offsets() -> None:
    payload = _sample_change_request_payload()
    pdf_bytes = generate_change_request_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_bytes[-128:]
    assert len(pdf_bytes) > 1500


def test_change_request_revalidation_enforces_missing_originals_and_non_auto_approval() -> None:
    tampered = _sample_change_request_payload()
    tampered.original_budget_amount = None
    tampered.additional_cost_amount = 5000.0
    tampered.revised_budget = ChangeRequestMetricItem(
        label="Revised total budget",
        formatted_value="INR 99,999",
        source="system_calculated",
        source_label="System-calculated",
    )
    tampered.approval_status = "draft"
    tampered.approval_notice = "Client Approved Automatically!"

    revalidated = revalidate_change_request_payload(tampered)
    assert revalidated.original_budget.formatted_value == "Not provided"
    assert revalidated.revised_budget.formatted_value == "Not provided"
    assert revalidated.revised_budget.source == "not_provided"
    assert "does NOT constitute client approval" in revalidated.approval_notice


def test_change_request_pdf_endpoint_validates_exact_evidence_offsets_and_review_status() -> None:
    base_json = _sample_change_request_payload().model_dump(mode="json")

    # 1. Exact valid quote & offsets pass (200)
    ok_res = client.post("/export/change-request/pdf", json=base_json)
    assert ok_res.status_code == 200
    assert ok_res.headers["content-type"] == "application/pdf"
    assert ok_res.content.startswith(b"%PDF-")

    # 2. Incorrect quote fails (422)
    bad_quote = _sample_change_request_payload().model_dump(mode="json")
    bad_quote["accepted_changes"][0]["evidence_quote"] = "add a payment gateway"
    assert client.post("/export/change-request/pdf", json=bad_quote).status_code == 422

    # 3. Incorrect start offset fails (422)
    bad_start = _sample_change_request_payload().model_dump(mode="json")
    bad_start["accepted_changes"][0]["evidence_start"] += 1
    assert client.post("/export/change-request/pdf", json=bad_start).status_code == 422

    # 4. Incorrect end offset fails (422)
    bad_end = _sample_change_request_payload().model_dump(mode="json")
    bad_end["accepted_changes"][0]["evidence_end"] -= 1
    assert client.post("/export/change-request/pdf", json=bad_end).status_code == 422

    # 5. Out-of-range offsets fail (422)
    out_of_range = _sample_change_request_payload().model_dump(mode="json")
    out_of_range["accepted_changes"][0]["evidence_end"] = 9999
    assert client.post("/export/change-request/pdf", json=out_of_range).status_code == 422

    # 6. Empty / whitespace evidence fails (422)
    empty_quote = _sample_change_request_payload().model_dump(mode="json")
    empty_quote["accepted_changes"][0]["evidence_quote"] = "   "
    assert client.post("/export/change-request/pdf", json=empty_quote).status_code == 422

    # 7. Rejected changes cannot enter accepted_changes (422)
    rejected_item = _sample_change_request_payload().model_dump(mode="json")
    rejected_item["accepted_changes"][0]["review_status"] = "rejected"
    assert client.post("/export/change-request/pdf", json=rejected_item).status_code == 422

    # 8. Pending changes cannot enter accepted_changes (422)
    pending_item = _sample_change_request_payload().model_dump(mode="json")
    pending_item["accepted_changes"][0]["review_status"] = "pending"
    assert client.post("/export/change-request/pdf", json=pending_item).status_code == 422

    # 9. needs_review / unresolved items cannot enter accepted_changes (422)
    needs_review_item = _sample_change_request_payload().model_dump(mode="json")
    needs_review_item["accepted_changes"][0]["change_type"] = "needs_review"
    assert client.post("/export/change-request/pdf", json=needs_review_item).status_code == 422


def test_change_request_pdf_endpoint_validates_empty_negative_and_approval_date() -> None:
    payload = _sample_change_request_payload()

    no_changes = payload.model_copy(update={"accepted_changes": []})
    assert (
        client.post(
            "/export/change-request/pdf", json=no_changes.model_dump(mode="json")
        ).status_code
        == 400
    )

    bad_json = payload.model_dump(mode="json")
    bad_json["additional_cost_amount"] = -100
    assert client.post("/export/change-request/pdf", json=bad_json).status_code == 422

    no_date = payload.model_copy(
        update={"approval_status": "approved", "approval_date": None}
    )
    assert (
        client.post(
            "/export/change-request/pdf", json=no_date.model_dump(mode="json")
        ).status_code
        == 422
    )

    approved_ok = payload.model_copy(
        update={
            "approval_status": "approved",
            "approval_date": "2026-12-14",
            "approval_notes": "Approved via email.",
        }
    )
    res_app = client.post(
        "/export/change-request/pdf", json=approved_ok.model_dump(mode="json")
    )
    assert res_app.status_code == 200
    assert res_app.content.startswith(b"%PDF-")


def test_change_request_pdf_validates_manual_calendar_deadlines_and_preserves_not_provided() -> None:
    payload = _sample_change_request_payload()

    for bad_date in (
        "2027-02-29",
        "February 30, 2027",
        "April 31, 2027",
        "02/30/2027",
        "ASAP",
        "Invalid date",
    ):
        bad_orig = payload.model_copy(update={"original_deadline": bad_date})
        assert (
            client.post(
                "/export/change-request/pdf", json=bad_orig.model_dump(mode="json")
            ).status_code
            == 422
        )

        bad_rev = payload.model_copy(update={"revised_deadline": bad_date})
        assert (
            client.post(
                "/export/change-request/pdf", json=bad_rev.model_dump(mode="json")
            ).status_code
            == 422
        )

    # Valid manual leap-year date and "Not provided" revised deadline succeed without auto-calculation
    valid_manual = payload.model_copy(
        update={
            "original_deadline": "10 May 2027",
            "revised_deadline": "2028-02-29",
        }
    )
    revalidated = revalidate_change_request_payload(valid_manual)
    assert revalidated.original_deadline == "10 May 2027"
    assert revalidated.revised_deadline == "2028-02-29"

    not_provided_rev = payload.model_copy(
        update={
            "original_deadline": "May 10, 2027",
            "revised_deadline": "Not provided",
        }
    )
    revalidated_np = revalidate_change_request_payload(not_provided_rev)
    assert revalidated_np.original_deadline == "May 10, 2027"
    assert revalidated_np.revised_deadline == "Not provided"
    assert (
        client.post(
            "/export/change-request/pdf",
            json=not_provided_rev.model_dump(mode="json"),
        ).status_code
        == 200
    )