from app.checklist import compute_completeness, detect_missing_decisions
from app.evidence import verify_and_build_findings
from app.questions import generate_questions
from app.schemas import LLMExtractionItem


def test_vague_request_surfaces_missing_decisions_and_zero_resolved() -> None:
    text = "Build a modern website quickly"
    confirmed, unclear, _, _, _ = verify_and_build_findings(text, [])
    missing = detect_missing_decisions(text, confirmed, unclear)
    questions = generate_questions(unclear, missing)
    completeness = compute_completeness(confirmed, unclear, missing, questions)

    assert confirmed == []
    assert len(unclear) == 2  # "modern" and "quickly"
    assert len(missing) >= 5
    assert completeness.resolved_count == 0
    assert completeness.total_count == 8

    # High-priority questions must appear before medium and low
    priorities = [q.priority for q in questions]
    rank = {"high": 0, "medium": 1, "low": 2}
    assert priorities == sorted(priorities, key=lambda p: rank[p])


def test_online_booking_does_not_assume_payment_and_flags_workflow_gap() -> None:
    text = "I need a website for my consulting business that lets clients book consultations online."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Consulting website",
            description="Website for consulting business",
            status="confirmed",
            evidence_quote="website for my consulting business",
        ),
        LLMExtractionItem(
            category="features",
            title="Online consultation booking",
            description="Clients can book consultations online",
            status="confirmed",
            evidence_quote="lets clients book consultations online",
        ),
    ]

    confirmed, unclear, _, _, _ = verify_and_build_findings(text, items)
    missing = detect_missing_decisions(text, confirmed, unclear)
    questions = generate_questions(unclear, missing)
    completeness = compute_completeness(confirmed, unclear, missing, questions)

    # Project type is fully resolved (1 of 8); features still has a missing workflow question
    assert completeness.resolved_count == 1
    assert any("workflow" in m.title.lower() for m in missing)
    assert all("project_type" != q.category for q in questions)