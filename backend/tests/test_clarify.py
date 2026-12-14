from fastapi.testclient import TestClient

from app.clarify import evaluate_clarification_answer, extract_capability_polarities
from app.main import _request_timestamps, app
from app.schemas import ClarifyEvaluateRequest

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def test_definitive_answer_allows_confirmation() -> None:
    res = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q1",
            question="Which specific pages or screens do you need? Please list them.",
            category="pages",
            answer="Home, Services, Pricing, Contact",
        )
    )
    assert res.status == "decision_confirmed"
    assert res.can_confirm is True
    assert res.is_incomplete is False
    assert res.is_contradictory is False


def test_undecided_and_vague_answers_generate_followups_and_block_confirm() -> None:
    undecided = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q1",
            question="Which pages do you need?",
            category="pages",
            answer="We haven't decided yet.",
        )
    )
    assert undecided.status == "answer_received_unresolved"
    assert undecided.can_confirm is False
    assert undecided.follow_up_question is not None

    vague = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q2",
            question="What is the exact launch date?",
            category="deadline",
            answer="ASAP",
        )
    )
    assert vague.status == "needs_clarification"
    assert vague.can_confirm is False
    assert vague.follow_up_question is not None


def test_deadline_rejects_invalid_calendar_dates_while_allowing_leap_year_and_timeframes() -> None:
    for invalid_date in (
        "February 30, 2027",
        "2027-02-29",
        "April 31, 2027",
        "02/30/2027",
        "2027-13-01",
    ):
        res = evaluate_clarification_answer(
            ClarifyEvaluateRequest(
                question_id="Q2",
                question="What is your target launch date?",
                category="deadline",
                answer=invalid_date,
            )
        )
        assert res.status == "needs_clarification"
        assert res.can_confirm is False
        assert "Invalid calendar date" in (res.reason or "")

    leap_ok = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q2",
            question="What is your target launch date?",
            category="deadline",
            answer="February 29, 2028",
        )
    )
    assert leap_ok.status == "decision_confirmed"
    assert leap_ok.can_confirm is True

    timeframe_ok = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q2",
            question="What is your target launch date?",
            category="deadline",
            answer="within 6 weeks",
        )
    )
    assert timeframe_ok.status == "decision_confirmed"
    assert timeframe_ok.can_confirm is True


def test_incomplete_multipart_answers_are_flagged_with_targeted_followup() -> None:
    content_res = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q5",
            question="Who will write the text copy, how many photos will you send, in what formats, and by when?",
            category="content",
            answer="I will send 10 photos in PNG format.",
        )
    )
    assert content_res.status == "needs_clarification"
    assert content_res.can_confirm is False
    assert content_res.is_incomplete is True
    assert "who writes/provides the content copy" in content_res.missing_parts
    assert "delivery date" in content_res.missing_parts
    assert content_res.follow_up_question is not None

    pages_res = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q1",
            question="Which specific pages do you need? Please list them.",
            category="pages",
            answer="5 pages",
        )
    )
    assert pages_res.is_incomplete is True
    assert pages_res.can_confirm is False

    pay_res = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q3",
            question="Is payment required upfront and which payment methods should be supported?",
            category="features",
            answer="Yes, require upfront payment.",
        )
    )
    assert pay_res.is_incomplete is True
    assert pay_res.can_confirm is False
    assert "Stripe" in (pay_res.follow_up_question or "")


def test_followup_answer_combining_with_parent_resolves_remaining_parts() -> None:
    # Still missing delivery date on follow-up -> stays incomplete
    partial_followup = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q5-F1",
            question="Please also confirm who writes/provides the content copy and delivery date.",
            category="content",
            answer="Developer writes the text copy.",
            parent_question="Who will write the text copy, how many photos, in what formats, and by when?",
            parent_answer="I will send 10 photos in PNG format.",
            target_missing_parts=["who writes/provides the content copy", "delivery date"],
        )
    )
    assert partial_followup.can_confirm is False
    assert partial_followup.is_incomplete is True
    assert "delivery date" in partial_followup.missing_parts

    # Supplies both copy author and concrete delivery date -> confirms cleanly
    complete_followup = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q5-F1",
            question="Please also confirm who writes/provides the content copy and delivery date.",
            category="content",
            answer="Developer writes the text copy and photos will be delivered by July 10, 2027.",
            parent_question="Who will write the text copy, how many photos, in what formats, and by when?",
            parent_answer="I will send 10 photos in PNG format.",
            target_missing_parts=["who writes/provides the content copy", "delivery date"],
        )
    )
    assert complete_followup.can_confirm is True
    assert complete_followup.status == "decision_confirmed"


def test_clause_level_negation_handles_compound_answers_without_false_contradictions() -> None:
    # Example 1: Online payment required, recurring billing excluded
    p1 = extract_capability_polarities(
        "Online payment is required, but recurring billing should not be included."
    )
    assert p1["online payment"] is True
    assert p1["recurring billing"] is False

    # Example 2: Payment required, login is not
    p2 = extract_capability_polarities("Payment is required, login is not.")
    assert p2["online payment"] is True
    assert p2["user login/accounts"] is False

    # Example 3: Login required, admin access is not
    p3 = extract_capability_polarities("Login is required, but admin access is not.")
    assert p3["user login/accounts"] is True
    assert p3["admin access/dashboard"] is False

    # Example 4: No online payment, delivery is required -> must NOT conflict with Confirmed "Delivery required"
    ex4 = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q3",
            question="How should payment and fulfillment work?",
            category="features",
            answer="No online payment, but delivery is required.",
            confirmed_items=["Delivery required", "No online payment"],
        )
    )
    assert ex4.is_contradictory is False
    assert ex4.can_confirm is True

    # Example 5: Need payment, not recurring subscriptions -> must NOT conflict with Confirmed "Online payment"
    ex5 = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q3",
            question="Which payment setup is needed?",
            category="features",
            answer="We need payment via Stripe, not recurring subscriptions.",
            confirmed_items=["Online payment via Stripe"],
        )
    )
    assert ex5.is_contradictory is False
    assert ex5.can_confirm is True

    # Genuine contradiction on same capability IS still caught
    real_conflict = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q3",
            question="How should payment work?",
            category="features",
            answer="Online payment is required via Stripe, login is not.",
            confirmed_items=["No online payment"],
        )
    )
    assert real_conflict.is_contradictory is True
    assert real_conflict.can_confirm is False


def test_contradictions_against_confirmed_scope_or_internal_counts_are_blocked() -> None:
    pay_conflict = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q3",
            question="How should payment work?",
            category="features",
            answer="Customers pay online via Stripe.",
            confirmed_items=["No online payment"],
        )
    )
    assert pay_conflict.is_contradictory is True
    assert pay_conflict.can_confirm is False
    assert pay_conflict.status == "needs_clarification"
    assert len(pay_conflict.contradicts_with) >= 1

    date_conflict = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q4",
            question="Confirm milestone date.",
            category="deadline",
            answer="June 1, 2027",
            confirmed_answers={"Q2": "July 15, 2027"},
        )
    )
    assert date_conflict.is_contradictory is True
    assert date_conflict.can_confirm is False

    page_mismatch = evaluate_clarification_answer(
        ClarifyEvaluateRequest(
            question_id="Q1",
            question="Which pages do you need?",
            category="pages",
            answer="3 pages: Home, About, Services, Pricing, Contact",
        )
    )
    assert page_mismatch.is_contradictory is True
    assert page_mismatch.can_confirm is False


def test_clarify_evaluate_endpoint_works_and_validates_empty_question() -> None:
    bad = client.post(
        "/clarify/evaluate",
        json={
            "question_id": "Q1",
            "question": "   ",
            "category": "pages",
            "answer": "Home, Contact",
        },
    )
    assert bad.status_code == 400

    ok = client.post(
        "/clarify/evaluate",
        json={
            "question_id": "Q1",
            "question": "Which pages do you need?",
            "category": "pages",
            "answer": "Home, Services, Contact",
        },
    )
    assert ok.status_code == 200
    data = ok.json()
    assert data["can_confirm"] is True
    assert data["status"] == "decision_confirmed"