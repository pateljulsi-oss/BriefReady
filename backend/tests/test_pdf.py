from fastapi.testclient import TestClient

from app.main import _request_timestamps, app
from app.pdf_export import generate_brief_pdf, revalidate_export_payload
from app.schemas import (
    ALL_CATEGORIES,
    BriefExportRequest,
    BriefField,
    ClarificationQuestion,
    DeliverableItem,
    EvidenceSpan,
    Finding,
)

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def _sample_export_payload(long_mode: bool = False) -> BriefExportRequest:
    confirmed = [
        Finding(
            id="C1",
            status="confirmed",
            title="Website for a consulting business",
            description="Client wants a website built for their consulting business.",
            category="project_type",
            category_label="Project type",
            priority="medium",
            evidence=EvidenceSpan(
                quote="website for my consulting business",
                start=20,
                end=54,
                verified=True,
            ),
        )
    ]
    unclear = [
        Finding(
            id="U1",
            status="unclear",
            title="Visual style",
            description="Subjective look",
            category="design_direction",
            category_label="Design direction",
            priority="medium",
            evidence=EvidenceSpan(quote="modern", start=13, end=19, verified=True),
            reason='"modern" has no concrete meaning',
        )
    ]
    missing = [
        Finding(
            id="M1",
            status="missing",
            title="Number and names of pages or screens",
            description="No page list stated",
            category="pages",
            category_label="Pages",
            priority="high",
        )
    ]
    questions = [
        ClarificationQuestion(
            id="Q1",
            question="Which specific pages do you need?",
            reason="Defines page count",
            finding_ids=["M1"],
            category="pages",
            priority="high",
            answer="Home, Services, Pricing, Contact",
            resolved=True,
            clarification_status="decision_confirmed",
        ),
        ClarificationQuestion(
            id="Q2",
            question="Can you share 2-3 reference sites?",
            reason="Clarifies modern",
            finding_ids=["U1"],
            category="design_direction",
            priority="medium",
            answer="",
            resolved=False,
            clarification_status="awaiting_answer",
        ),
    ]
    brief_fields = [
        BriefField(
            key="project_overview",
            label="Project overview",
            value="Website for a consulting business",
            is_confirmed=True,
            source_finding_ids=["C1"],
        ),
        BriefField(
            key="pages",
            label="Pages or screens",
            value="Home, Services, Pricing, Contact",
            is_confirmed=True,
            answered_by_question_id="Q1",
        ),
        BriefField(
            key="deadline_constraints",
            label="Deadline and timeline",
            value="To be confirmed",
            is_confirmed=False,
            asked_in_question_ids=["Q2"],
        ),
    ]
    deliverables = [
        DeliverableItem(
            id="D1",
            text="Website for a consulting business",
            finding_id="C1",
            is_confirmed=True,
            completed=False,
        ),
        DeliverableItem(
            id="TBC-1",
            text="Definition of done",
            finding_id="M2",
            is_confirmed=False,
            completed=False,
        ),
    ]

    if long_mode:
        for idx in range(2, 26):
            confirmed.append(
                Finding(
                    id=f"C{idx}",
                    status="confirmed",
                    title=f"Long requirement #{idx} with extended scope details",
                    description="Detailed description " * 8,
                    category="features",
                    category_label="Features",
                    priority="high",
                    evidence=EvidenceSpan(
                        quote=f"requirement {idx}",
                        start=0,
                        end=10,
                        verified=True,
                    ),
                )
            )
            deliverables.append(
                DeliverableItem(
                    id=f"D{idx}",
                    text=f"Deliverable item #{idx} — verified scope component",
                    finding_id=f"C{idx}",
                    is_confirmed=True,
                    completed=(idx % 2 == 0),
                )
            )

    return BriefExportRequest(
        original_request='Hi, I need a modern website for my consulting business. <script>alert("xss")</script> 🚀',
        mode_label="Demo mode — sample analysis",
        resolved_count=2,
        total_count=9,
        version_label="v2",
        confirmed=confirmed,
        unclear=unclear,
        missing=missing,
        questions=questions,
        brief_fields=brief_fields,
        deliverables=deliverables,
    )


def test_generate_brief_pdf_returns_valid_pdf_bytes_and_handles_special_chars() -> None:
    payload = _sample_export_payload(long_mode=False)
    pdf_bytes = generate_brief_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_bytes[-128:]
    assert len(pdf_bytes) > 1500


def test_generate_brief_pdf_handles_long_multipage_content_and_repeated_calls() -> None:
    payload = _sample_export_payload(long_mode=True)
    pdf_first = generate_brief_pdf(payload)
    pdf_second = generate_brief_pdf(payload)
    assert pdf_first.startswith(b"%PDF-")
    assert pdf_second.startswith(b"%PDF-")
    assert len(pdf_first) > 4000


def test_export_pdf_endpoint_returns_download_headers_and_rejects_empty_or_oversized() -> None:
    bad_res = client.post(
        "/export/pdf",
        json={"original_request": "Need a website", "brief_fields": []},
    )
    assert bad_res.status_code == 400

    oversized_res = client.post(
        "/export/pdf",
        json={
            "original_request": "a" * 6001,
            "brief_fields": [
                {"key": "pages", "label": "Pages", "value": "To be confirmed", "is_confirmed": False}
            ],
        },
    )
    assert oversized_res.status_code == 413

    payload = _sample_export_payload(long_mode=False)
    ok_res = client.post("/export/pdf", json=payload.model_dump(mode="json"))
    assert ok_res.status_code == 200
    assert ok_res.headers["content-type"] == "application/pdf"
    assert "briefready-project-brief.pdf" in ok_res.headers.get("content-disposition", "")
    assert ok_res.content.startswith(b"%PDF-")


# --- Stage 3 Security & Trust-Boundary Regression Tests ---


def test_manipulated_pdf_payload_cannot_bypass_evidence_verification() -> None:
    raw_msg = "Build a website where customers can order online."
    tampered_payload = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=2,
        total_count=9,
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Online ordering",
                description="Customers can order online.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="order online",
                    start=0,  # Wrong offset supplied by tampered client
                    end=5,
                    verified=True,
                ),
            ),
            Finding(
                id="C2",
                status="confirmed",
                title="Integrate Stripe payment gateway",
                description="Customers pay via Stripe checkout.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="order online",
                    start=34,
                    end=46,
                    verified=True,  # Forged client flag on unsupported claim
                ),
            ),
            Finding(
                id="C3",
                status="confirmed",
                title="Admin dashboard",
                description="Includes full admin dashboard.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="full admin dashboard",  # Fake quote not in raw_msg
                    start=0,
                    end=20,
                    verified=True,
                ),
            ),
        ],
        brief_fields=[
            BriefField(
                key="confirmed_features",
                label="Confirmed features",
                value="Integrate Stripe payment gateway; Admin dashboard",
                is_confirmed=True,
                source_finding_ids=["C2", "C3"],  # Only references downgraded fakes
            ),
            BriefField(
                key="pages",
                label="Pages or screens",
                value="5 pages proposed by developer",
                is_confirmed=True,
                edited_by_user=True,
                source_finding_ids=["C1"],  # Edited fields must clear source_finding_ids
            ),
        ],
        deliverables=[
            DeliverableItem(
                id="D2",
                text="Integrate Stripe payment gateway",
                finding_id="C2",
                is_confirmed=True,
                completed=False,
            )
        ],
    )

    revalidated, notes = revalidate_export_payload(tampered_payload)

    # Only C1 remains Confirmed, and its wrong offsets (0..5) were recalculated to 34..46!
    assert [c.id for c in revalidated.confirmed] == ["C1"]
    assert revalidated.confirmed[0].evidence is not None
    assert (
        raw_msg[revalidated.confirmed[0].evidence.start : revalidated.confirmed[0].evidence.end]
        == "order online"
    )

    # C2 and C3 were downgraded to Unclear
    assert {u.id for u in revalidated.unclear} == {"C2", "C3"}
    assert all(u.downgraded for u in revalidated.unclear)
    assert len(notes) >= 2

    # Brief field backed only by fake C2/C3 reverted to To be confirmed
    by_key = {f.key: f for f in revalidated.brief_fields}
    assert by_key["confirmed_features"].value == "To be confirmed"
    assert by_key["confirmed_features"].is_confirmed is False

    # User-edited field cannot claim source_finding_ids
    assert by_key["pages"].source_finding_ids == []

    # Deliverable linked to downgraded C2 demoted to unconfirmed
    assert revalidated.deliverables[0].is_confirmed is False

    # Still renders valid PDF bytes with revalidation notice
    pdf_bytes = generate_brief_pdf(tampered_payload)
    assert pdf_bytes.startswith(b"%PDF-")


# --- Round 3 Critical PDF Clarification Revalidation Regression Tests ---


def test_pdf_rejects_incomplete_yes_and_forged_brief_field_even_when_marked_confirmed() -> None:
    raw_msg = "Build a consultation website where clients can book sessions online."
    tampered = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=2,
        total_count=9,
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Online consultation booking",
                description="Clients can book sessions online.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="book sessions online",
                    start=45,
                    end=65,
                    verified=True,
                ),
            )
        ],
        missing=[
            Finding(
                id="M1",
                status="missing",
                title="Booking/ordering workflow: payment and pricing",
                description="Payment method and provider unstated.",
                category="features",
                category_label="Features",
                priority="high",
                resolved_by_user=True,
                user_answer="yes",
            )
        ],
        questions=[
            ClarificationQuestion(
                id="Q1",
                question="Which payment method and provider should be used?",
                reason="Determines payment integration",
                finding_ids=["M1"],
                category="features",
                priority="high",
                answer="yes",
                resolved=True,  # Tampered client flag
                clarification_status="decision_confirmed",
            )
        ],
        brief_fields=[
            BriefField(
                key="confirmed_features",
                label="Confirmed features",
                value="Use Stripe recurring billing.",  # Forged value not matching Q1 or C1
                is_confirmed=True,
                source_finding_ids=["C1"],
                asked_in_question_ids=["Q1"],
                answered_by_question_id="Q1",
            ),
            BriefField(
                key="constraints",
                label="Constraints",
                value="HIPAA and SOC2 certified",
                is_confirmed=True,  # Forged confirmed with no backing finding or question
                source_finding_ids=[],
            ),
        ],
        deliverables=[
            DeliverableItem(
                id="TBC-1",
                text="Booking/ordering workflow: payment and pricing: yes",
                finding_id="M1",
                is_confirmed=True,
                completed=True,
            )
        ],
    )

    revalidated, notes = revalidate_export_payload(tampered)

    # Q1 ("yes") must be rejected from decision_confirmed
    q1 = revalidated.questions[0]
    assert q1.resolved is False
    assert q1.clarification_status != "decision_confirmed"
    assert q1.is_incomplete is True

    # M1 forged resolved_by_user=True must be cleared
    assert revalidated.missing[0].resolved_by_user is False
    assert revalidated.missing[0].user_answer is None

    # BriefField must NOT keep "Use Stripe recurring billing."; falls back strictly to verified C1
    by_key = {f.key: f for f in revalidated.brief_fields}
    assert by_key["confirmed_features"].value == "Online consultation booking"
    assert by_key["confirmed_features"].answered_by_question_id is None
    assert by_key["confirmed_features"].source_finding_ids == ["C1"]

    # Unbacked confirmed field must revert to To be confirmed
    assert by_key["constraints"].value == "To be confirmed"
    assert by_key["constraints"].is_confirmed is False

    # Deliverable backed by rejected M1/Q1 must be demoted
    assert revalidated.deliverables[0].is_confirmed is False
    assert revalidated.deliverables[0].completed is False
    assert len(notes) >= 2

    pdf_bytes = generate_brief_pdf(tampered)
    assert pdf_bytes.startswith(b"%PDF-")


def test_pdf_rejects_vague_and_contradictory_clarifications_while_preserving_valid_ones() -> None:
    raw_msg = "Build a website for our studio with no online payment."
    payload = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=4,
        total_count=9,
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Website for studio",
                description="Build a website for the studio.",
                category="project_type",
                category_label="Project type",
                priority="medium",
                evidence=EvidenceSpan(
                    quote="website for our studio",
                    start=8,
                    end=30,
                    verified=True,
                ),
            ),
            Finding(
                id="C2",
                status="confirmed",
                title="No online payment",
                description="Client excluded online payment.",
                category="constraints",
                category_label="Constraints",
                priority="high",
                evidence=EvidenceSpan(
                    quote="no online payment",
                    start=36,
                    end=53,
                    verified=True,
                ),
            ),
        ],
        missing=[
            Finding(
                id="M1",
                status="missing",
                title="Pages",
                description="Pages not stated",
                category="pages",
                category_label="Pages",
                priority="high",
                resolved_by_user=True,
                user_answer="Home, Services, Pricing, Contact",
            ),
            Finding(
                id="M2",
                status="missing",
                title="Target launch date",
                description="Deadline unstated",
                category="deadline",
                category_label="Deadline",
                priority="high",
                resolved_by_user=True,
                user_answer="ASAP",
            ),
            Finding(
                id="M3",
                status="missing",
                title="Payment rule",
                description="Payment unstated",
                category="features",
                category_label="Features",
                priority="high",
                resolved_by_user=True,
                user_answer="Use Stripe checkout",
            ),
        ],
        questions=[
            ClarificationQuestion(
                id="Q1",
                question="Which pages do you need?",
                reason="Page scope",
                finding_ids=["M1"],
                category="pages",
                priority="high",
                answer="Home, Services, Pricing, Contact",  # Legitimate valid answer
                resolved=True,
                clarification_status="decision_confirmed",
            ),
            ClarificationQuestion(
                id="Q2",
                question="What is your target launch date?",
                reason="Timeline",
                finding_ids=["M2"],
                category="deadline",
                priority="high",
                answer="ASAP",  # Vague answer marked confirmed by client
                resolved=True,
                clarification_status="decision_confirmed",
            ),
            ClarificationQuestion(
                id="Q3",
                question="Which payment method should be used?",
                reason="Payment",
                finding_ids=["M3"],
                category="features",
                priority="high",
                answer="Use Stripe checkout",  # Contradicts C2 ("No online payment")
                resolved=True,
                clarification_status="decision_confirmed",
            ),
            ClarificationQuestion(
                id="Q4",
                question="What is your target budget cap?",
                reason="Budget",
                finding_ids=[],
                category="constraints",
                priority="medium",
                answer="Maximum $4,000 USD",  # Legitimate valid answer
                resolved=True,
                clarification_status="decision_confirmed",
            ),
        ],
        brief_fields=[
            BriefField(
                key="pages",
                label="Pages or screens",
                value="Home, Services, Pricing, Contact",
                is_confirmed=True,
                answered_by_question_id="Q1",
            ),
            BriefField(
                key="deadline_constraints",
                label="Deadline and timeline",
                value="ASAP",
                is_confirmed=True,
                answered_by_question_id="Q2",
            ),
            BriefField(
                key="confirmed_features",
                label="Confirmed features",
                value="Use Stripe checkout",
                is_confirmed=True,
                answered_by_question_id="Q3",
            ),
            BriefField(
                key="constraints",
                label="Constraints",
                value="No online payment; Q4: Maximum $4,000 USD",
                is_confirmed=True,
                source_finding_ids=["C2"],
                asked_in_question_ids=["Q4"],
                answered_by_question_id="Q4",
            ),
        ],
        deliverables=[],
    )

    revalidated, notes = revalidate_export_payload(payload)
    q_map = {q.id: q for q in revalidated.questions}

    # Legitimate answers Q1 and Q4 remain confirmed
    assert q_map["Q1"].resolved is True
    assert q_map["Q1"].clarification_status == "decision_confirmed"
    assert q_map["Q4"].resolved is True
    assert q_map["Q4"].clarification_status == "decision_confirmed"

    # Vague Q2 ("ASAP") and contradictory Q3 ("Use Stripe checkout" vs "No online payment") rejected
    assert q_map["Q2"].resolved is False
    assert q_map["Q2"].clarification_status == "needs_clarification"
    assert q_map["Q3"].resolved is False
    assert q_map["Q3"].clarification_status == "needs_clarification"
    assert q_map["Q3"].is_contradictory is True

    # Multiple clarification-backed brief fields: valid ones stay confirmed, invalid revert to TBC
    by_key = {f.key: f for f in revalidated.brief_fields}
    assert by_key["pages"].value == "Home, Services, Pricing, Contact"
    assert by_key["pages"].is_confirmed is True
    assert by_key["constraints"].value == "No online payment; Q4: Maximum $4,000 USD"
    assert by_key["constraints"].is_confirmed is True

    assert by_key["deadline_constraints"].value == "To be confirmed"
    assert by_key["deadline_constraints"].is_confirmed is False
    assert by_key["confirmed_features"].value == "To be confirmed"
    assert by_key["confirmed_features"].is_confirmed is False

    # Missing items reflect actual validation outcome
    m_map = {m.id: m for m in revalidated.missing}
    assert m_map["M1"].resolved_by_user is True
    assert m_map["M2"].resolved_by_user is False
    assert m_map["M3"].resolved_by_user is False
    assert len(notes) >= 2


def test_pdf_rejects_tampered_brief_value_behind_valid_question_and_cross_q_conflict() -> None:
    raw_msg = "Build a website for our bakery."
    payload = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=2,
        total_count=9,
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Bakery website",
                description="Website for bakery.",
                category="project_type",
                category_label="Project type",
                priority="medium",
                evidence=EvidenceSpan(
                    quote="website for our bakery",
                    start=8,
                    end=30,
                    verified=True,
                ),
            )
        ],
        questions=[
            ClarificationQuestion(
                id="Q1",
                question="Which payment method and provider should be used?",
                reason="Payment",
                finding_ids=[],
                category="features",
                priority="high",
                answer="PayPal standard checkout",
                resolved=True,
                clarification_status="decision_confirmed",
            ),
            ClarificationQuestion(
                id="Q2",
                question="What is your target launch date?",
                reason="Deadline",
                finding_ids=[],
                category="deadline",
                priority="high",
                answer="May 10, 2027",
                resolved=True,
                clarification_status="decision_confirmed",
            ),
            ClarificationQuestion(
                id="Q3",
                question="Confirm final milestone launch date",
                reason="Deadline",
                finding_ids=[],
                category="deadline",
                priority="high",
                answer="July 20, 2027",  # Contradicts Q2
                resolved=True,
                clarification_status="decision_confirmed",
            ),
        ],
        brief_fields=[
            BriefField(
                key="confirmed_features",
                label="Confirmed features",
                value="Use Stripe recurring billing.",  # Tampered: does NOT match Q1's "PayPal standard checkout"
                is_confirmed=True,
                answered_by_question_id="Q1",
            )
        ],
        deliverables=[],
    )

    revalidated, notes = revalidate_export_payload(payload)
    by_key = {f.key: f for f in revalidated.brief_fields}
    q_map = {q.id: q for q in revalidated.questions}

    # Tampered BriefField.value reset to Q1's actual verified answer
    assert by_key["confirmed_features"].value == "PayPal standard checkout"
    assert by_key["confirmed_features"].is_confirmed is True

    # Cross-question conflicting deadlines caught
    assert q_map["Q2"].resolved is False
    assert q_map["Q3"].resolved is False
    assert q_map["Q2"].is_contradictory is True
    assert q_map["Q3"].is_contradictory is True
    assert len(notes) >= 2


# --- Critical Fix 1: Backend-Calculated Summary Counts Regression Tests ---


def test_pdf_overrides_forged_resolved_and_total_counts_on_empty_project_without_downgrades() -> None:
    empty_forged = BriefExportRequest(
        original_request="   ",
        resolved_count=9,  # Forged client count
        total_count=20,  # Forged total count
        confirmed=[],
        unclear=[],
        missing=[],
        questions=[],
        brief_fields=[
            BriefField(
                key="unresolved_decisions",
                label="Unresolved decisions",
                value="None — all 9 decision categories resolved",
                is_confirmed=True,
            )
        ],
        deliverables=[],
    )

    revalidated, notes = revalidate_export_payload(empty_forged)
    assert notes == []
    assert revalidated.resolved_count == 0
    assert revalidated.total_count == 9
    assert revalidated.brief_fields[0].is_confirmed is False
    assert "Project type" in revalidated.brief_fields[0].value

    res = client.post("/export/pdf", json=empty_forged.model_dump(mode="json"))
    assert res.status_code == 200
    assert res.content.startswith(b"%PDF-")


def test_pdf_overrides_forged_counts_for_partial_categories_and_user_deliverables_with_no_downgrades() -> None:
    raw_msg = "Build a consulting website showing our services."
    partial_forged = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=9,  # Forged: only 2 categories are actually settled
        total_count=2,  # Forged denominator
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Consulting website",
                description="Website for consulting.",
                category="project_type",
                category_label="Project type",
                priority="medium",
                evidence=EvidenceSpan(
                    quote="consulting website",
                    start=8,
                    end=26,
                    verified=True,
                ),
            ),
            Finding(
                id="C2",
                status="confirmed",
                title="Show services",
                description="Show services.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="showing our services",
                    start=27,
                    end=47,
                    verified=True,
                ),
            ),
        ],
        unclear=[],
        missing=[],
        questions=[],
        brief_fields=[
            BriefField(
                key="project_overview",
                label="Project overview",
                value="Consulting website",
                is_confirmed=True,
                source_finding_ids=["C1"],
            )
        ],
        deliverables=[
            DeliverableItem(
                id="D-custom-1",
                text="Provide launch checklist walkthrough",
                finding_id=None,
                is_confirmed=True,
                completed=False,
            )
        ],
    )

    revalidated, notes = revalidate_export_payload(partial_forged)
    assert notes == []
    assert revalidated.resolved_count == 2
    assert revalidated.total_count == 9
    # User-added deliverable remains preserved without inflating settled categories
    assert len(revalidated.deliverables) == 1
    assert revalidated.deliverables[0].is_confirmed is True
    assert revalidated.deliverables[0].finding_id is None


def test_pdf_overrides_forged_counts_when_downgrades_occur_and_allows_fully_settled_9_of_9() -> None:
    # Part A: Downgrade notices with forged summary counts
    raw_msg = "Build a website for our studio."
    downgrade_forged = BriefExportRequest(
        original_request=raw_msg,
        resolved_count=9,
        total_count=15,
        confirmed=[
            Finding(
                id="C1",
                status="confirmed",
                title="Studio website",
                description="Website for studio.",
                category="project_type",
                category_label="Project type",
                priority="medium",
                evidence=EvidenceSpan(
                    quote="website for our studio",
                    start=8,
                    end=30,
                    verified=True,
                ),
            ),
            Finding(
                id="C2",
                status="confirmed",
                title="Stripe checkout",
                description="Pay via Stripe.",
                category="features",
                category_label="Features",
                priority="high",
                evidence=EvidenceSpan(
                    quote="Stripe checkout",  # Fake quote -> downgraded
                    start=0,
                    end=5,
                    verified=True,
                ),
            ),
        ],
        brief_fields=[
            BriefField(
                key="project_overview",
                label="Project overview",
                value="Studio website",
                is_confirmed=True,
                source_finding_ids=["C1"],
            )
        ],
        deliverables=[],
    )

    revalidated_down, notes_down = revalidate_export_payload(downgrade_forged)
    assert len(notes_down) >= 1
    assert revalidated_down.resolved_count == 1
    assert revalidated_down.total_count == 9

    # Part B: Genuine 9/9 settled categories (even if client passed 0/1)
    settled_all_nine = BriefExportRequest(
        original_request=(
            "Build a consulting website with Home and Contact pages, service showcase, "
            "I'll send text copy, clean minimal style like Stripe.com, launch May 10, 2027, "
            "budget max $3000, client sends assets, passes mobile and desktop QA."
        ),
        resolved_count=0,
        total_count=1,
        confirmed=[
            Finding(
                id=f"C{idx}",
                status="confirmed",
                title=f"Settled {cat}",
                description=f"Settled {cat}",
                category=cat,
                category_label=cat,
                priority="medium",
                evidence=EvidenceSpan(
                    quote=quote,
                    start=0,
                    end=len(quote),
                    verified=True,
                ),
            )
            for idx, (cat, quote) in enumerate(
                [
                    ("project_type", "consulting website"),
                    ("pages", "Home and Contact pages"),
                    ("features", "service showcase"),
                    ("content", "I'll send text copy"),
                    ("design_direction", "like Stripe.com"),
                    ("deadline", "launch May 10, 2027"),
                    ("constraints", "budget max $3000"),
                    ("responsibilities", "client sends assets"),
                    ("definition_of_done", "mobile and desktop QA"),
                ],
                start=1,
            )
        ],
        brief_fields=[
            BriefField(
                key="unresolved_decisions",
                label="Unresolved decisions",
                value="Placeholder",
                is_confirmed=False,
            )
        ],
        deliverables=[],
    )

    # Align confirmed titles so verify_claim_support approves each genuine category quote
    for f in settled_all_nine.confirmed:
        assert f.evidence is not None
        f.title = f.evidence.quote
        f.description = f.evidence.quote

    revalidated_full, notes_full = revalidate_export_payload(settled_all_nine)
    assert notes_full == []
    assert revalidated_full.resolved_count == len(ALL_CATEGORIES) == 9
    assert revalidated_full.total_count == 9
    assert revalidated_full.brief_fields[0].is_confirmed is True