from app.brief import build_deliverables_checklist, build_project_brief
from app.checklist import detect_missing_decisions
from app.evidence import verify_and_build_findings
from app.questions import generate_questions
from app.schemas import LLMExtractionItem


def test_brief_never_invents_fields_for_vague_request() -> None:
    text = "Build a modern website quickly"
    confirmed, unclear, _, _, _ = verify_and_build_findings(text, [])
    missing = detect_missing_decisions(text, confirmed, unclear)
    questions = generate_questions(unclear, missing)

    brief = build_project_brief(confirmed, unclear, missing, questions)
    deliverables = build_deliverables_checklist(confirmed, missing)

    by_key = {f.key: f for f in brief}
    required_keys = {
        "project_overview",
        "confirmed_requirements",
        "confirmed_features",
        "pages",
        "deliverables",
        "client_responsibilities",
        "developer_responsibilities",
        "deadline_constraints",
        "unresolved_decisions",
        "definition_of_done",
    }
    assert required_keys.issubset(by_key.keys())

    assert by_key["project_overview"].value == "To be confirmed"
    assert by_key["confirmed_features"].value == "To be confirmed"
    assert by_key["pages"].value == "To be confirmed"
    assert by_key["deadline_constraints"].value == "To be confirmed"
    assert by_key["deadline_constraints"].client_hint == 'client said "quickly"'
    assert by_key["design_direction"].client_hint == 'client said "modern"'
    assert by_key["definition_of_done"].value == "To be confirmed"

    assert all(not d.is_confirmed for d in deliverables)


def test_brief_and_deliverables_include_only_confirmed_items() -> None:
    text = "Need a web app with task list and user profile. Launch ASAP."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Web application",
            description="Build a web app",
            status="confirmed",
            evidence_quote="web app",
        ),
        LLMExtractionItem(
            category="features",
            title="Task list and user profile",
            description="Includes task list and user profile",
            status="confirmed",
            evidence_quote="task list and user profile",
        ),
    ]

    confirmed, unclear, _, _, _ = verify_and_build_findings(text, items)
    missing = detect_missing_decisions(text, confirmed, unclear)
    questions = generate_questions(unclear, missing)

    brief = build_project_brief(confirmed, unclear, missing, questions)
    deliverables = build_deliverables_checklist(confirmed, missing)

    by_key = {f.key: f for f in brief}
    assert by_key["project_overview"].value == "Web application"
    assert by_key["confirmed_features"].value == "Task list and user profile"
    assert by_key["deadline_constraints"].value == "To be confirmed"

    confirmed_delivs = [d for d in deliverables if d.is_confirmed]
    assert len(confirmed_delivs) == 2
    assert all(d.completed is False for d in confirmed_delivs)