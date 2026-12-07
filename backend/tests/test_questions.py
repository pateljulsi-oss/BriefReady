from app.brief import build_project_brief
from app.checklist import compute_completeness, detect_missing_decisions
from app.evidence import verify_and_build_findings
from app.questions import generate_questions
from app.schemas import ALL_CATEGORIES, LLMExtractionItem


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
    assert completeness.total_count == len(ALL_CATEGORIES)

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

    assert completeness.resolved_count == 1
    assert any("workflow" in m.title.lower() for m in missing)
    assert all("project_type" != q.category for q in questions)


def test_providing_photos_still_flags_copy_formats_and_delivery_date() -> None:
    text = "Build a business website. I will provide the website photographs."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Business website",
            description="Build a business website",
            status="confirmed",
            evidence_quote="business website",
        ),
        LLMExtractionItem(
            category="responsibilities",
            title="Client provides website photographs",
            description="Client will provide photographs",
            status="confirmed",
            evidence_quote="I will provide the website photographs",
        ),
    ]

    confirmed, unclear, _, _, _ = verify_and_build_findings(text, items)
    missing = detect_missing_decisions(text, confirmed, unclear)
    missing_titles = " | ".join(m.title.lower() for m in missing)

    assert "copy" in missing_titles
    assert "quantity" in missing_titles or "formats" in missing_titles
    assert "delivery deadline" in missing_titles


def test_naming_one_page_still_flags_remaining_pages_while_full_scope_settles_it() -> None:
    partial_text = "Build a web app. We definitely need a Pricing page."
    partial_items = [
        LLMExtractionItem(
            category="project_type",
            title="Web application",
            description="Build a web app",
            status="confirmed",
            evidence_quote="web app",
        ),
        LLMExtractionItem(
            category="pages",
            title="Pricing page",
            description="Includes a Pricing page",
            status="confirmed",
            evidence_quote="Pricing page",
        ),
    ]
    c1, u1, _, _, _ = verify_and_build_findings(partial_text, partial_items)
    m1 = detect_missing_decisions(partial_text, c1, u1)
    assert any(m.category == "pages" and "remaining" in m.title.lower() for m in m1)

    full_text = "Build a 4-page website (Home, Services, Pricing, Contact)."
    full_items = [
        LLMExtractionItem(
            category="pages",
            title="4-page website (Home, Services, Pricing, Contact)",
            description="4 pages: Home, Services, Pricing, Contact",
            status="confirmed",
            evidence_quote="4-page website (Home, Services, Pricing, Contact)",
        )
    ]
    c2, u2, _, _, _ = verify_and_build_findings(full_text, full_items)
    m2 = detect_missing_decisions(full_text, c2, u2)
    assert not any(m.category == "pages" for m in m2)


def test_in_order_to_does_not_falsely_trigger_booking_or_ordering_workflow() -> None:
    text = "Build a portfolio website in order to showcase our engineering projects."
    items = [
        LLMExtractionItem(
            category="project_type",
            title="Portfolio website",
            description="Build a portfolio website",
            status="confirmed",
            evidence_quote="portfolio website",
        ),
        LLMExtractionItem(
            category="features",
            title="Showcase engineering projects",
            description="Showcase engineering projects",
            status="confirmed",
            evidence_quote="showcase our engineering projects",
        ),
    ]

    confirmed, unclear, _, _, _ = verify_and_build_findings(text, items)
    missing = detect_missing_decisions(text, confirmed, unclear)
    assert not any("workflow" in m.title.lower() for m in missing)


def test_partial_booking_and_stripe_ordering_still_flag_independent_workflow_slots() -> None:
    free_booking_text = "Build a portal where clients can book a free consultation."
    booking_items = [
        LLMExtractionItem(
            category="features",
            title="Free consultation booking",
            description="Clients can book a free consultation",
            status="confirmed",
            evidence_quote="book a free consultation",
        )
    ]
    c_book, u_book, _, _, _ = verify_and_build_findings(free_booking_text, booking_items)
    m_book = detect_missing_decisions(free_booking_text, c_book, u_book)
    book_titles = [m.title.lower() for m in m_book]

    assert not any("payment and pricing" in t for t in book_titles)
    assert any("scheduling or fulfillment" in t for t in book_titles)
    assert any("confirmations" in t for t in book_titles)
    assert any("cancellation" in t for t in book_titles)
    assert any("user roles" in t for t in book_titles)

    stripe_order_text = "Build an online store where customers order online and pay via Stripe."
    order_items = [
        LLMExtractionItem(
            category="features",
            title="Online ordering with Stripe payment",
            description="Customers order online and pay via Stripe",
            status="confirmed",
            evidence_quote="order online and pay via Stripe",
        )
    ]
    c_ord, u_ord, _, _, _ = verify_and_build_findings(stripe_order_text, order_items)
    m_ord = detect_missing_decisions(stripe_order_text, c_ord, u_ord)
    ord_titles = [m.title.lower() for m in m_ord]

    assert not any("payment and pricing" in t for t in ord_titles)
    assert any("scheduling or fulfillment" in t for t in ord_titles)
    assert any("confirmations" in t for t in ord_titles)
    assert any("cancellation" in t for t in ord_titles)


# --- Fix 5 Regression Tests: Explicit Constraints Extraction & Missing Coverage ---


def test_explicit_constraints_populate_brief_while_unmentioned_constraints_stay_missing() -> None:
    # Case 1: Only technical/platform/security constraints stated -> budget still Missing
    tech_text = (
        "Build a company website that must use WordPress, be GDPR compliant, "
        "and load under 2 seconds."
    )
    tech_items = [
        LLMExtractionItem(
            category="constraints",
            title="WordPress technology constraint",
            description="Site must use WordPress.",
            status="confirmed",
            evidence_quote="must use WordPress",
        ),
        LLMExtractionItem(
            category="constraints",
            title="GDPR compliance constraint",
            description="Site must be GDPR compliant.",
            status="confirmed",
            evidence_quote="GDPR compliant",
        ),
        LLMExtractionItem(
            category="constraints",
            title="Load time under 2 seconds",
            description="Performance target under 2 seconds.",
            status="confirmed",
            evidence_quote="load under 2 seconds",
        ),
    ]
    c, u, _, _, _ = verify_and_build_findings(tech_text, tech_items)
    m = detect_missing_decisions(tech_text, c, u)
    qs = generate_questions(u, m)
    brief = build_project_brief(c, u, m, qs)

    by_key = {f.key: f for f in brief}
    assert "WordPress technology constraint" in by_key["constraints"].value
    assert "GDPR compliance constraint" in by_key["constraints"].value
    assert "Load time under 2 seconds" in by_key["constraints"].value
    assert any(item.category == "constraints" and "budget" in item.title.lower() for item in m)

    # Case 2: Vague budget/security terms ("cheap", "secure") stay Unclear and To be confirmed
    vague_text = "Build a cheap, secure mobile app."
    c_v, u_v, _, _, _ = verify_and_build_findings(vague_text, [])
    m_v = detect_missing_decisions(vague_text, c_v, u_v)
    qs_v = generate_questions(u_v, m_v)
    brief_v = build_project_brief(c_v, u_v, m_v, qs_v)

    assert any(item.category == "constraints" for item in u_v)
    assert {f.key: f for f in brief_v}["constraints"].value == "To be confirmed"