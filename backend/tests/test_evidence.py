from fastapi.testclient import TestClient

from app.checklist import detect_missing_decisions
from app.evidence import verify_and_build_findings, verify_quote
from app.main import _request_timestamps, app
from app.schemas import LLMExtractionItem
from app.vague_terms import detect_vague_terms


def test_verify_quote_exact_match_and_offsets() -> None:
    text = "We need a client portal with document upload."
    span = verify_quote(text, "client portal")
    assert span is not None
    assert span.verified is True
    assert text[span.start : span.end] == "client portal"


def test_verify_quote_case_and_whitespace_flexible_preserves_original_slice() -> None:
    text = "It should show our services and let clients book consultations."
    span = verify_quote(text, "Show   our Services")
    assert span is not None
    assert span.verified is True
    assert span.quote == "show our services"
    assert text[span.start : span.end] == "show our services"


def test_hallucinated_confirmed_quote_is_downgraded_with_warning() -> None:
    text = "I need a website for my consulting business."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Consulting website",
            description="Build a website",
            status="confirmed",
            evidence_quote="website for my consulting business",
        ),
        LLMExtractionItem(
            category="features",
            title="Stripe payment gateway",
            description="Accept credit card payments",
            status="confirmed",
            evidence_quote="stripe payment gateway",
        ),
    ]

    confirmed, unclear, _, stats, warnings = verify_and_build_findings(text, items)
    assert len(confirmed) == 1
    assert confirmed[0].title == "Consulting website"
    assert len(unclear) == 1
    assert unclear[0].title == "Stripe payment gateway"
    assert unclear[0].downgraded is True
    assert unclear[0].evidence is None
    assert stats.downgraded_count == 1
    assert any("downgraded" in w.lower() for w in warnings)


def test_hallucinated_unclear_quote_is_dropped() -> None:
    text = "Build a web app for tracking tasks."
    items = [
        LLMExtractionItem(
            category="deadline",
            title="Made up timeline",
            description="Invented urgency",
            status="unclear",
            evidence_quote="by next Friday",
            reason="No exact date",
        )
    ]

    confirmed, unclear, _, _, warnings = verify_and_build_findings(text, items)
    assert confirmed == []
    assert unclear == []
    assert any("dropped" in w.lower() for w in warnings)


def test_purely_vague_confirmed_item_is_downgraded() -> None:
    text = "Build a modern website ASAP."
    items = [
        LLMExtractionItem(
            category="design_direction",
            title="Modern look",
            description="Modern style",
            status="confirmed",
            evidence_quote="modern",
        )
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 1
    assert any(u.evidence and u.evidence.quote == "modern" and u.downgraded for u in unclear)


def test_vague_term_detector_catches_standard_words_with_boundaries() -> None:
    text = "We want a modern, simple, clean, professional, user-friendly site quickly and ASAP."
    hits, _ = detect_vague_terms(text)
    phrases = {h.phrase.lower() for h in hits}
    assert {
        "modern",
        "simple",
        "clean",
        "professional",
        "user-friendly",
        "quickly",
        "asap",
    }.issubset(phrases)

    monsoon_hits, _ = detect_vague_terms("A weather tracker for monsoon season.")
    assert all(h.phrase.lower() != "soon" for h in monsoon_hits)


def test_existing_quote_with_unsupported_payment_claim_is_downgraded() -> None:
    text = "Build a website where customers can order online."
    items = [
        LLMExtractionItem(
            category="features",
            title="Integrate Stripe payment gateway",
            description="Customers pay online via Stripe checkout.",
            status="confirmed",
            evidence_quote="order online",
        )
    ]

    confirmed, unclear, _, stats, warnings = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 1
    assert len(unclear) == 1
    assert unclear[0].downgraded is True
    assert unclear[0].evidence is not None
    assert unclear[0].evidence.verified is True
    assert unclear[0].evidence.claim_supported is False
    assert (
        "stripe" in (unclear[0].reason or "").lower()
        or "payment" in (unclear[0].reason or "").lower()
    )
    assert any("downgraded" in w.lower() for w in warnings)


def test_partially_supported_claim_with_extra_ungrounded_features_is_downgraded() -> None:
    text = "We need a site to show our menu."
    items = [
        LLMExtractionItem(
            category="features",
            title="Menu display with calorie filtering and multi-language support",
            description="Show menu items with calorie filters and multi-language translation.",
            status="confirmed",
            evidence_quote="show our menu",
        )
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 1
    assert unclear[0].downgraded is True
    assert unclear[0].evidence is not None
    assert unclear[0].evidence.claim_supported is False


def test_existing_quote_cannot_support_invented_page_count_or_admin_dashboard() -> None:
    text = "Build a modern website for our agency."
    items = [
        LLMExtractionItem(
            category="pages",
            title="5-page site with admin dashboard",
            description="Includes 5 pages and an admin dashboard.",
            status="confirmed",
            evidence_quote="website for our agency",
        )
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 1
    assert any(u.downgraded and u.title == "5-page site with admin dashboard" for u in unclear)


def test_hedged_quote_cannot_be_confirmed() -> None:
    text = "We will need maybe 5 pages and launch around July 15."
    items = [
        LLMExtractionItem(
            category="pages",
            title="5 pages",
            description="Site has 5 pages",
            status="confirmed",
            evidence_quote="maybe 5 pages",
        ),
        LLMExtractionItem(
            category="deadline",
            title="July 15 launch",
            description="Launch on July 15",
            status="confirmed",
            evidence_quote="around July 15",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 2
    assert len(unclear) == 2


def test_valid_paraphrased_claims_remain_confirmed_across_domains() -> None:
    text = (
        "Build a web app for our fitness studio where members can log in, "
        "book consultations online, and view class schedules. I'll send you the copy and images."
    )
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Web application for fitness studio",
            description="Client requested a web app for a fitness studio.",
            status="confirmed",
            evidence_quote="web app for our fitness studio",
        ),
        LLMExtractionItem(
            category="features",
            title="User authentication",
            description="Members can log in to the web app.",
            status="confirmed",
            evidence_quote="members can log in",
        ),
        LLMExtractionItem(
            category="features",
            title="Online consultation booking",
            description="Members can book consultations online.",
            status="confirmed",
            evidence_quote="book consultations online",
        ),
        LLMExtractionItem(
            category="features",
            title="Class schedule display",
            description="Displays class schedules to members.",
            status="confirmed",
            evidence_quote="view class schedules",
        ),
        LLMExtractionItem(
            category="responsibilities",
            title="Client provides copy and images",
            description="Client stated they will supply copy and images.",
            status="confirmed",
            evidence_quote="I'll send you the copy and images",
        ),
    ]

    confirmed, _, _, stats, _ = verify_and_build_findings(text, items)
    assert len(confirmed) == 5
    assert stats.downgraded_count == 0
    assert all(f.evidence and f.evidence.claim_supported for f in confirmed)


def test_raw_multiline_whitespace_request_preserves_exact_original_offsets() -> None:
    _request_timestamps.clear()
    raw_request = (
        "Hi,   I need a\n\n"
        "modern  website for my consulting business.\n"
        "It should   show our services and let clients book consultations online."
    )
    test_client = TestClient(app)
    res = test_client.post("/analyze", json={"request": raw_request, "demo_mode": True})
    assert res.status_code == 200
    data = res.json()
    assert data["original_request"] == raw_request
    for finding in data["confirmed"] + data["unclear"]:
        ev = finding["evidence"]
        if ev and ev["verified"]:
            assert raw_request[ev["start"] : ev["end"]] == ev["quote"]


def test_negated_quote_cannot_confirm_positive_feature_and_skips_false_workflow() -> None:
    text = (
        "Build a website to book consultations online. "
        "Do not include online payment and no login required."
    )
    bad_polarity_items = [
        LLMExtractionItem(
            category="features",
            title="Online consultation booking",
            description="Clients can book consultations online.",
            status="confirmed",
            evidence_quote="book consultations online",
        ),
        LLMExtractionItem(
            category="features",
            title="Online payment",
            description="Includes online payment.",
            status="confirmed",
            evidence_quote="Do not include online payment",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, bad_polarity_items)
    assert [c.title for c in confirmed] == ["Online consultation booking"]
    assert any(u.title == "Online payment" and u.downgraded for u in unclear)
    assert stats.downgraded_count == 1

    missing = detect_missing_decisions(text, confirmed, unclear)
    missing_titles = [m.title.lower() for m in missing]
    assert not any("user roles" in t for t in missing_titles)
    assert not any("payment and pricing" in t for t in missing_titles)


def test_explicit_exclusion_phrasing_can_remain_confirmed() -> None:
    text = "Build an online booking site with no online payment."
    items = [
        LLMExtractionItem(
            category="constraints",
            title="No online payment",
            description="Client explicitly excluded online payment.",
            status="confirmed",
            evidence_quote="no online payment",
        )
    ]
    confirmed, _, _, stats, _ = verify_and_build_findings(text, items)
    assert len(confirmed) == 1
    assert confirmed[0].title == "No online payment"
    assert stats.downgraded_count == 0


def test_conflicting_deadlines_or_capabilities_are_downgraded_as_contradictions() -> None:
    text = (
        "Launch on May 10, 2027. Actually we need the launch on April 1, 2027. "
        "Customers can pay via Stripe, with no Stripe integration."
    )
    items = [
        LLMExtractionItem(
            category="deadline",
            title="May 10, 2027 launch",
            description="Target launch May 10, 2027.",
            status="confirmed",
            evidence_quote="Launch on May 10, 2027",
        ),
        LLMExtractionItem(
            category="deadline",
            title="April 1, 2027 launch",
            description="Target launch April 1, 2027.",
            status="confirmed",
            evidence_quote="launch on April 1, 2027",
        ),
        LLMExtractionItem(
            category="features",
            title="Stripe payment",
            description="Customers can pay via Stripe.",
            status="confirmed",
            evidence_quote="pay via Stripe",
        ),
        LLMExtractionItem(
            category="constraints",
            title="No Stripe integration",
            description="Client excluded Stripe integration.",
            status="confirmed",
            evidence_quote="no Stripe integration",
        ),
    ]

    confirmed, unclear, _, stats, warnings = verify_and_build_findings(text, items)
    assert confirmed == []
    assert len(unclear) == 4
    assert stats.downgraded_count == 4
    assert any("contradictory" in w.lower() for w in warnings)


# --- Stage 4 Edge-Case Regression Tests ---


def test_payment_cannot_justify_recurring_subscription_and_booking_cannot_justify_ordering() -> None:
    text = "Accept one-time payment via Stripe and let clients book consultations."
    items = [
        LLMExtractionItem(
            category="features",
            title="Recurring monthly subscription billing",
            description="Charge recurring monthly subscriptions.",
            status="confirmed",
            evidence_quote="one-time payment via Stripe",
        ),
        LLMExtractionItem(
            category="features",
            title="Online product ordering cart",
            description="Customers add items to an ordering cart.",
            status="confirmed",
            evidence_quote="book consultations",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 2
    assert len(unclear) == 2


def test_similar_prefixes_and_unmentioned_integrations_are_not_falsely_confirmed() -> None:
    text = "Build a portfolio website showing revenue charts and consultation booking."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Client portal",
            description="Interactive client portal.",
            status="confirmed",
            evidence_quote="portfolio website",
        ),
        LLMExtractionItem(
            category="features",
            title="Charge fees",
            description="Charge client fees.",
            status="confirmed",
            evidence_quote="revenue charts",
        ),
        LLMExtractionItem(
            category="features",
            title="Zoom video and HubSpot CRM integration",
            description="Sync consultations with Zoom and HubSpot.",
            status="confirmed",
            evidence_quote="consultation booking",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 3
    assert len(unclear) == 3


# --- Critical Fix 2: Description-Level Claim-Support Regression Tests ---


def test_short_quote_with_overloaded_security_scalability_animation_description_is_downgraded() -> None:
    text = "I need a website for my consulting business."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Website",
            description=(
                "A secure, scalable, accessible website with custom animation and "
                "performance optimization."
            ),
            status="confirmed",
            evidence_quote="website",
        )
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 1
    assert len(unclear) == 1
    assert unclear[0].downgraded is True
    assert unclear[0].evidence is not None
    assert unclear[0].evidence.verified is True
    assert unclear[0].evidence.claim_supported is False


def test_unsupported_security_performance_animation_and_extra_adjective_descriptions_are_rejected() -> None:
    text = "We need a user login, a web dashboard, a landing page, and a photo gallery."
    items = [
        LLMExtractionItem(
            category="constraints",
            title="User login",
            description="User login with enterprise encryption, 2FA, and SSL security.",
            status="confirmed",
            evidence_quote="user login",
        ),
        LLMExtractionItem(
            category="features",
            title="Web dashboard",
            description="Web dashboard with CDN caching and sub-second latency optimization.",
            status="confirmed",
            evidence_quote="web dashboard",
        ),
        LLMExtractionItem(
            category="design_direction",
            title="Landing page",
            description="Landing page featuring custom parallax animations and transitions.",
            status="confirmed",
            evidence_quote="landing page",
        ),
        LLMExtractionItem(
            category="features",
            title="Photo gallery",
            description="Bespoke interactive gallery with dark mode and drag-and-drop builder.",
            status="confirmed",
            evidence_quote="photo gallery",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert confirmed == []
    assert stats.downgraded_count == 4
    assert len(unclear) == 4
    assert all(u.downgraded and u.evidence and u.evidence.claim_supported is False for u in unclear)


def test_contradictory_description_vs_title_and_legitimate_paraphrase_handling() -> None:
    text = (
        "Build a website with no online payment, let clients book consultations, "
        "and display our services."
    )
    items = [
        # Contradictory: negated title vs positive description
        LLMExtractionItem(
            category="constraints",
            title="No online payment",
            description="Customers pay online during checkout.",
            status="confirmed",
            evidence_quote="no online payment",
        ),
        # Legitimate negated constraint
        LLMExtractionItem(
            category="constraints",
            title="No online payment excluded",
            description="Client explicitly excluded online payment.",
            status="confirmed",
            evidence_quote="no online payment",
        ),
        # Legitimate paraphrase
        LLMExtractionItem(
            category="features",
            title="Online appointment scheduling",
            description="Client allows users to schedule appointments.",
            status="confirmed",
            evidence_quote="book consultations",
        ),
    ]

    confirmed, unclear, _, stats, _ = verify_and_build_findings(text, items)
    assert len(confirmed) == 2
    assert stats.downgraded_count == 1
    assert any(u.downgraded and "contradictory" in (u.reason or "").lower() for u in unclear)