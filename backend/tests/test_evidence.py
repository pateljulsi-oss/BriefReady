from app.evidence import verify_and_build_findings, verify_quote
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
    assert {"modern", "simple", "clean", "professional", "user-friendly", "quickly", "asap"}.issubset(
        phrases
    )

    # Word boundary check: "soon" should NOT match inside "monsoon"
    monsoon_hits, _ = detect_vague_terms("A weather tracker for monsoon season.")
    assert all(h.phrase.lower() != "soon" for h in monsoon_hits)