from fastapi.testclient import TestClient
import pytest
from starlette.requests import Request

from app.config import settings
from app.main import RATE_LIMIT_MAX, _client_ip, _request_timestamps, app

client = TestClient(app)


def setup_function() -> None:
    _request_timestamps.clear()


def _make_request(
    client_tuple: tuple[str, int] | None,
    headers: list[tuple[bytes, bytes]] | None = None,
) -> Request:
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/analyze",
        "headers": headers or [],
        "client": client_tuple,
    }
    return Request(scope)


def test_direct_client_connection_ignores_spoofed_forwarded_for_and_rate_limits(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_ips", "")
    req = _make_request(
        ("203.0.113.10", 54321),
        headers=[(b"x-forwarded-for", b"198.51.100.99")],
    )
    assert _client_ip(req) == "203.0.113.10"

    # Spoofing rotating X-Forwarded-For values on direct connection must NOT bypass rate limit
    for idx in range(RATE_LIMIT_MAX):
        res = client.post(
            "/analyze",
            json={"request": "Build a website for my bakery.", "demo_mode": True},
            headers={"X-Forwarded-For": f"198.51.100.{idx + 1}"},
        )
        assert res.status_code == 200

    blocked = client.post(
        "/analyze",
        json={"request": "Build a website for my bakery.", "demo_mode": True},
        headers={"X-Forwarded-For": "198.51.100.250"},
    )
    assert blocked.status_code == 429


def test_trusted_proxy_uses_rightmost_ip_and_blocks_leftmost_spoofing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_ips", "10.0.0.0/24")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)

    # Single trusted forwarded IP
    req_single = _make_request(
        ("10.0.0.5", 443),
        headers=[(b"x-forwarded-for", b"198.51.100.25")],
    )
    assert _client_ip(req_single) == "198.51.100.25"

    # Multiple forwarded IPs: attacker spoofed leftmost, proxy appended rightmost real IP
    req_multi = _make_request(
        ("10.0.0.5", 443),
        headers=[(b"x-forwarded-for", b"203.0.113.99, 198.51.100.25")],
    )
    assert _client_ip(req_multi) == "198.51.100.25"

    # Multi-hop trusted proxy chain (hops=2)
    monkeypatch.setattr(settings, "trusted_proxy_hops", 2)
    req_two_hops = _make_request(
        ("10.0.0.5", 443),
        headers=[(b"x-forwarded-for", b"203.0.113.99, 198.51.100.25, 10.0.0.9")],
    )
    assert _client_ip(req_two_hops) == "198.51.100.25"


def test_untrusted_peer_even_with_valid_forwarded_header_cannot_spoof(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_ips", "10.0.0.1")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)

    # Direct connection from untrusted peer 198.51.100.50 trying to spoof 1.1.1.1
    req = _make_request(
        ("198.51.100.50", 12345),
        headers=[(b"x-forwarded-for", b"1.1.1.1")],
    )
    assert _client_ip(req) == "198.51.100.50"


def test_malformed_and_empty_forwarded_headers_fall_back_safely(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_ips", "10.0.0.1")
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)

    for bad_header in [b"", b"   ", b" , , ", b"not-an-ip", b"198.51.100.25, 999.999.999.999"]:
        req = _make_request(
            ("10.0.0.1", 443),
            headers=[(b"x-forwarded-for", bad_header)],
        )
        assert _client_ip(req) == "10.0.0.1"


def test_missing_client_host_returns_unknown_and_ignores_headers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_ips", "10.0.0.1")
    req_none = _make_request(
        None,
        headers=[(b"x-forwarded-for", b"198.51.100.25")],
    )
    assert _client_ip(req_none) == "unknown"

    req_empty_host = _make_request(
        ("", 0),
        headers=[(b"x-forwarded-for", b"198.51.100.25")],
    )
    assert _client_ip(req_empty_host) == "unknown"