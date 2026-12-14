import json
import logging

from fastapi.testclient import TestClient
import httpx
import pytest
from pydantic import ValidationError

import app.analyzer as analyzer_module
import app.main as main_module
from app.config import Settings, settings
from app.main import (
    RATE_LIMIT_MAX,
    _prune_stale_rate_limit_entries,
    _request_timestamps,
    app,
)
from app.pdf_export import generate_brief_pdf, generate_change_request_pdf
from app.schemas import (
    BriefExportRequest,
    BriefField,
    ChangeRequestAcceptedChange,
    ChangeRequestExportRequest,
    ChangeRequestMetricItem,
)

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def test_security_headers_and_secret_redaction() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "no-referrer"
    assert res.headers.get("cache-control") == "no-store"

    cfg = Settings(
        gemini_api_key="super-secret-gemini-key-xyz",
        allowed_origins="*, http://localhost:5173/, ftp://bad.example.com, https://briefready.app/",
    )
    assert "super-secret-gemini-key-xyz" not in repr(cfg)
    assert cfg.cors_origins == ["http://localhost:5173", "https://briefready.app"]

    with pytest.raises(ValidationError):
        Settings(gemini_model="../evil/path")


def test_raw_body_size_limit_and_invalid_content_length(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "max_request_body_bytes", 2048)

    oversized_body = json.dumps({"request": "x" * 3000})
    res = client.post(
        "/analyze",
        content=oversized_body,
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert "maximum allowed size" in res.json()["detail"].lower()

    bad_len = client.post(
        "/analyze",
        content=b"{}",
        headers={"Content-Type": "application/json", "Content-Length": "not-a-number"},
    )
    assert bad_len.status_code == 400


def test_rate_limit_includes_retry_after_and_prunes_stale_ips() -> None:
    for _ in range(RATE_LIMIT_MAX):
        ok = client.post(
            "/analyze",
            json={"request": "Build a consulting website.", "demo_mode": True},
        )
        assert ok.status_code == 200

    limited = client.post(
        "/analyze",
        json={"request": "Build a consulting website.", "demo_mode": True},
    )
    assert limited.status_code == 429
    retry_after = int(limited.headers.get("retry-after", "0"))
    assert 1 <= retry_after <= 60

    _request_timestamps.clear()
    for i in range(1200):
        _request_timestamps[f"192.0.2.{i % 250}:{i}"] = [0.0]
    _prune_stale_rate_limit_entries(1000.0)
    assert len(_request_timestamps) == 0


def test_provider_safety_null_content_and_http_502_recover_via_failover_without_key_leak(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret_key = "AIzaSy-secret-never-leak-this"
    monkeypatch.setattr(settings, "gemini_api_key", secret_key)
    monkeypatch.setattr(settings, "gemini_model", "gemini-3.5-flash-lite")

    primary_calls = {"count": 0}
    fallback_calls: list[str] = []

    async def fake_post(self, url, headers=None, json=None, timeout=None):
        req = httpx.Request("POST", url)
        if "gemini-3.5-flash-lite" in url:
            primary_calls["count"] += 1
            if primary_calls["count"] == 1:
                return httpx.Response(
                    200,
                    json={"candidates": [{"finishReason": "SAFETY", "content": None}]},
                    request=req,
                )
            return httpx.Response(502, text="Upstream bad gateway", request=req)

        fallback_calls.append(url)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"items":[{"category":"project_type","title":"Agency website","description":"Build an agency website.","status":"confirmed","evidence_quote":"website for my agency"}]}'
                                }
                            ]
                        }
                    }
                ]
            },
            request=req,
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    with caplog.at_level(logging.INFO):
        res = client.post("/analyze", json={"request": "Build a website for my agency."})

    assert res.status_code == 200
    assert [c["title"] for c in res.json()["confirmed"]] == ["Agency website"]
    assert primary_calls["count"] == 2
    assert len(fallback_calls) == 1
    assert secret_key not in res.text
    assert secret_key not in caplog.text


def test_provider_auth_error_never_exposes_api_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    secret_key = "AIzaSy-very-private-key-999"
    monkeypatch.setattr(settings, "gemini_api_key", secret_key)

    async def fake_401(
        normalized_text: str, retry_error: str | None = None
    ) -> str:
        req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/x")
        resp = httpx.Response(401, text=f"Invalid key {secret_key}", request=req)
        raise httpx.HTTPStatusError("Unauthorized", request=req, response=resp)

    monkeypatch.setattr(analyzer_module, "_call_gemini", fake_401)
    res = client.post("/analyze", json={"request": "Build a website for my agency."})
    assert res.status_code == 502
    assert secret_key not in res.text


def test_unhandled_exceptions_and_validation_errors_hide_stack_traces(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    safe_client = TestClient(app, raise_server_exceptions=False)

    def broken_pdf(_payload):
        raise RuntimeError("secret-internal-filesystem-path /srv/private/db")

    monkeypatch.setattr(main_module, "generate_brief_pdf", broken_pdf)

    res_pdf = safe_client.post(
        "/export/pdf",
        json={
            "original_request": "Build a consulting website.",
            "brief_fields": [
                {
                    "key": "pages",
                    "label": "Pages",
                    "value": "To be confirmed",
                    "is_confirmed": False,
                }
            ],
        },
    )
    assert res_pdf.status_code == 500
    assert "secret-internal-filesystem-path" not in res_pdf.text
    assert "Traceback" not in res_pdf.text

    def broken_eval(_payload):
        raise RuntimeError("unexpected-internal-crash-token")

    monkeypatch.setattr(main_module, "evaluate_clarification_answer", broken_eval)
    res_500 = safe_client.post(
        "/clarify/evaluate",
        json={
            "question_id": "Q1",
            "question": "Which pages?",
            "category": "pages",
            "answer": "Home, About",
        },
    )
    assert res_500.status_code == 500
    assert "unexpected-internal-crash-token" not in res_500.text
    assert "Traceback" not in res_500.text

    # 422 validation handler rejects non-finite NaN & out-of-range floats and never echoes raw input
    res_nan = safe_client.post(
        "/export/change-request/pdf",
        content=b'{"original_budget_amount": NaN}',
        headers={"Content-Type": "application/json"},
    )
    assert res_nan.status_code == 422
    assert isinstance(res_nan.json()["detail"], list)
    assert "input" not in res_nan.json()["detail"][0]

    res_huge = safe_client.post(
        "/export/change-request/pdf",
        json={"original_budget_amount": 1e20, "approval_status": "bogus"},
    )
    assert res_huge.status_code == 422
    assert "bogus" not in res_huge.text


def test_brief_pdf_handles_max_length_request_control_chars_and_long_tokens() -> None:
    long_unbroken_token = "X" * 240
    long_request = (
        ("Build a consulting website with clear service descriptions. " * 90)
        + f"\x00\x07\x1b {long_unbroken_token}"
    )[:5950]

    payload = BriefExportRequest(
        original_request=long_request,
        mode_label="Test Mode",
        resolved_count=0,
        total_count=9,
        brief_fields=[
            BriefField(
                key="project_overview",
                label="Project overview",
                value="To be confirmed",
                is_confirmed=False,
            )
        ],
    )

    pdf_bytes = generate_brief_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_bytes[-128:]


def test_change_request_pdf_paginates_large_scope_and_deliverable_lists() -> None:
    msg = "Please add an admin dashboard."
    quote = "add an admin dashboard"
    start = msg.index(quote)
    end = start + len(quote)

    payload = ChangeRequestExportRequest(
        project_name="Large Multi-Page Project",
        version_label="CR-v1",
        created_at="2026-12-14T12:00:00Z",
        original_scope=[f"C{i}: Baseline requirement item #{i} with details" for i in range(1, 65)],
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
                reason="New feature requested.",
            )
        ],
        original_deliverables=[f"Original deliverable #{i}" for i in range(1, 65)],
        revised_deliverables=[f"Revised deliverable #{i}" for i in range(1, 66)],
        currency="USD",
        original_budget_amount=10000.0,
        additional_cost_amount=2500.0,
        original_effort_amount=20.0,
        additional_effort_amount=5.0,
        original_budget=ChangeRequestMetricItem(
            label="Original budget",
            formatted_value="USD 10,000",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        additional_cost=ChangeRequestMetricItem(
            label="Additional cost",
            formatted_value="USD 2,500",
            source="user_entered",
            source_label="Entered by freelancer",
        ),
        revised_budget=ChangeRequestMetricItem(
            label="Revised total budget",
            formatted_value="USD 12,500",
            source="system_calculated",
            source_label="System-calculated (Original + Additional)",
        ),
        original_effort=ChangeRequestMetricItem(
            label="Original effort",
            formatted_value="20 working days",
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
            formatted_value="25 working days",
            source="system_calculated",
            source_label="System-calculated (Original + Additional)",
        ),
        items_requiring_clarification=[f"Q{i}: Open clarification question #{i}" for i in range(1, 45)],
    )

    pdf_bytes = generate_change_request_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF-")
    assert b"%%EOF" in pdf_bytes[-128:]