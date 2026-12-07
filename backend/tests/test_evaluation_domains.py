import json
from pathlib import Path

import pytest

from app.brief import build_deliverables_checklist, build_project_brief
from app.checklist import compute_completeness, detect_missing_decisions
from app.evidence import verify_and_build_findings
from app.questions import generate_questions
from app.schemas import LLMExtractionItem

DATASET_PATH = Path(__file__).resolve().parent / "evaluation_dataset.json"
EVALUATION_CASES = json.loads(DATASET_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", EVALUATION_CASES, ids=[c["domain"] for c in EVALUATION_CASES])
def test_domain_evaluation_evidence_recall_brief_and_stability(case: dict) -> None:
    raw_text = case["request"]
    valid_items = [LLMExtractionItem.model_validate(item) for item in case["valid_claims"]]
    adversarial_items = [
        LLMExtractionItem.model_validate(item)
        for item in case["adversarial_unsupported_claims"]
    ]
    combined_items = valid_items + adversarial_items

    # 1. Stability across 3 repeated pipeline executions
    snapshots = []
    for _ in range(3):
        confirmed, unclear, vague_hits, stats, _ = verify_and_build_findings(
            raw_text, combined_items
        )
        missing = detect_missing_decisions(raw_text, confirmed, unclear)
        questions = generate_questions(unclear, missing)
        completeness = compute_completeness(confirmed, unclear, missing, questions)
        brief = build_project_brief(confirmed, unclear, missing, questions)
        deliverables = build_deliverables_checklist(confirmed, missing)
        snapshots.append(
            (
                [c.model_dump() for c in confirmed],
                [u.model_dump() for u in unclear],
                [m.model_dump() for m in missing],
                [q.model_dump() for q in questions],
                completeness.model_dump(),
                [b.model_dump() for b in brief],
                [d.model_dump() for d in deliverables],
                stats.model_dump(),
            )
        )

    assert snapshots[0] == snapshots[1] == snapshots[2]

    confirmed, unclear, vague_hits, stats, _ = verify_and_build_findings(
        raw_text, combined_items
    )
    missing = detect_missing_decisions(raw_text, confirmed, unclear)
    questions = generate_questions(unclear, missing)
    brief = build_project_brief(confirmed, unclear, missing, questions)

    # 2. Evidence accuracy: 100% of verified quotes match exact slice of raw_text
    for finding in confirmed + unclear:
        if finding.evidence and finding.evidence.verified:
            ev = finding.evidence
            assert raw_text[ev.start : ev.end] == ev.quote

    # 3. False Confirmed rate == 0 on adversarial unsupported claims
    confirmed_titles = {c.title for c in confirmed}
    for adv in adversarial_items:
        assert adv.title not in confirmed_titles
        assert any(u.title == adv.title and u.downgraded for u in unclear)

    # 4. Valid claims across each domain remain Confirmed
    for valid in valid_items:
        assert valid.title in confirmed_titles

    # 5. Vague-term coverage
    detected_vague_lower = {v.phrase.lower() for v in vague_hits}
    for expected_vague in case["expected_vague_phrases"]:
        assert expected_vague.lower() in detected_vague_lower

    # 6. Missing-decision recall & question relevance
    missing_text = " | ".join(m.title.lower() for m in missing)
    for kw in case["expected_missing_keywords"]:
        assert kw.lower() in missing_text
    assert all(q.finding_ids for q in questions)

    # 7. Brief correctness: no invented terms in Confirmed brief fields
    confirmed_brief_text = " | ".join(f.value for f in brief if f.is_confirmed).lower()
    for forbidden in case["must_not_invent_in_brief"]:
        assert forbidden.lower() not in confirmed_brief_text