from fastapi.testclient import TestClient
import pytest
from pydantic import ValidationError

import app.analyzer as analyzer_module
from app.config import settings
from app.main import _request_timestamps, app
from app.schemas import LLMExtractionResponse

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def test_pydantic_rejects_invalid_status_in_llm_output() -> None:
    with pytest.raises(ValidationError):
        LLMExtractionResponse.model_validate(
            {
                "items": [
                    {
                        "category": "pages",
                        "title": "5 pages",
                        "description": "Invented page count",
                        "status": "missing",
                        "evidence_quote": "5 pages",
                    }
                ]
            }
        )


def test_health_endpoint_does_not_leak_api_key() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "gemini_api_key" not in body


def test_analyze_rejects_empty_and_oversized_requests() -> None:
    empty_res = client.post("/analyze", json={"request": "   "})
    assert empty_res.status_code == 400

    oversized_res = client.post("/analyze", json={"request": "a" * 6001})
    assert oversized_res.status_code == 413


def test_missing_api_key_returns_clear_error_without_silent_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_api_key", "")
    res = client.post("/analyze", json={"request": "Build a website for my agency."})
    assert res.status_code == 503
    assert "GEMINI_API_KEY" in res.json()["detail"]


def test_explicit_demo_mode_sample_request_end_to_end() -> None:
    sample = (
        "Hi, I need a modern website for my consulting business. "
        "It should show our services and let clients book consultations online. "
        "I'll send you the copy and images. Need it ASAP, before our Q3 launch."
    )
    res = client.post("/analyze", json={"request": sample, "demo_mode": True})
    assert res.status_code == 200
    data = res.json()

    assert data["is_demo"] is True
    assert data["mode_label"] == "Demo mode — sample analysis"
    assert len(data["confirmed"]) == 4
    assert len(data["unclear"]) == 4
    assert len(data["missing"]) >= 4
    assert data["evidence_stats"]["verified_quotes"] == data["evidence_stats"]["total_quotes"]
    assert data["completeness"]["resolved_count"] == 1
    assert data["timings"] is not None
    assert data["timings"]["model_used"] == "demo"


def test_stream_endpoint_emits_progress_and_complete_event() -> None:
    sample = (
        "Hi, I need a modern website for my consulting business. "
        "It should show our services and let clients book consultations online."
    )
    res = client.post("/analyze/stream", json={"request": sample, "demo_mode": True})
    assert res.status_code == 200
    body = res.text
    assert '"type": "progress"' in body
    assert '"type": "complete"' in body


def test_invalid_llm_output_retries_once_then_returns_clear_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = {"count": 0}

    async def fake_bad_llm(normalized_text: str, retry_error: str | None = None) -> str:
        calls["count"] += 1
        return "NOT VALID JSON AT ALL"

    monkeypatch.setattr(settings, "gemini_api_key", "fake-key-for-test")
    monkeypatch.setattr(analyzer_module, "_call_gemini", fake_bad_llm)

    res = client.post("/analyze", json={"request": "Build a modern website quickly"})
    assert res.status_code == 502
    assert calls["count"] == 2
    assert "invalid structured json" in res.json()["detail"].lower()


def test_mobile_app_and_minimal_requests_never_invent_confirmed_items(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_mobile_llm(
        normalized_text: str, retry_error: str | None = None
    ) -> str:
        return """
        {
          "items": [
            {
              "category": "project_type",
              "title": "Mobile app for workout tracking",
              "description": "Mobile app to track workouts",
              "status": "confirmed",
              "evidence_quote": "mobile app for tracking workouts"
            },
            {
              "category": "pages",
              "title": "10 screens including iOS push notifications",
              "description": "Invented screen count",
              "status": "confirmed",
              "evidence_quote": "10 screens with push notifications"
            }
          ]
        }
        """

    monkeypatch.setattr(settings, "gemini_api_key", "fake-key-for-test")
    monkeypatch.setattr(analyzer_module, "_call_gemini", fake_mobile_llm)

    mobile_res = client.post(
        "/analyze",
        json={"request": "Need a fast mobile app for tracking workouts soon."},
    )
    assert mobile_res.status_code == 200
    data = mobile_res.json()

    assert [c["title"] for c in data["confirmed"]] == ["Mobile app for workout tracking"]
    assert any(u["downgraded"] is True for u in data["unclear"])
    assert any(u["evidence"] and u["evidence"]["quote"] == "fast" for u in data["unclear"])
    assert any(u["evidence"] and u["evidence"]["quote"] == "soon" for u in data["unclear"])