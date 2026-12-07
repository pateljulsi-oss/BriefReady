from dataclasses import dataclass
import re

from app.schemas import DecisionCategory, VagueTermHit


@dataclass(frozen=True)
class VagueTermRule:
    pattern: str
    category: DecisionCategory
    title: str
    reason: str
    clarification_needed: str


VAGUE_TERM_RULES: list[VagueTermRule] = [
    VagueTermRule(
        pattern=r"\bmodern\b",
        category="design_direction",
        title="Visual style",
        reason='"modern" has no concrete visual meaning',
        clarification_needed="Ask for 2–3 reference websites or apps whose look the client likes.",
    ),
    VagueTermRule(
        pattern=r"\bsimple\b",
        category="features",
        title="Scope complexity",
        reason='"simple" does not define which features or screens are excluded',
        clarification_needed="Ask which specific features and screens are in scope vs. out of scope.",
    ),
    VagueTermRule(
        pattern=r"\bclean\b",
        category="design_direction",
        title="Visual layout",
        reason='"clean" is subjective and does not specify layout or branding',
        clarification_needed="Ask for layout preferences, brand colors, or reference examples.",
    ),
    VagueTermRule(
        pattern=r"\basap\b",
        category="deadline",
        title="Urgency",
        reason='"ASAP" gives no concrete date',
        clarification_needed="Ask for the exact target launch date or hard external deadline.",
    ),
    VagueTermRule(
        pattern=r"\bsoon\b",
        category="deadline",
        title="Timeline",
        reason='"soon" gives no concrete date or timeframe',
        clarification_needed="Ask for a specific date or week when the project must be ready.",
    ),
    VagueTermRule(
        pattern=r"\bquickly\b",
        category="deadline",
        title="Delivery speed",
        reason='"quickly" does not specify an actual deadline or turnaround expectation',
        clarification_needed="Ask for the exact deadline and whether phased delivery is acceptable.",
    ),
    VagueTermRule(
        pattern=r"\bfast\b",
        category="features",
        title="Performance or speed expectation",
        reason='"fast" does not clarify whether it refers to delivery timeline or app performance',
        clarification_needed="Ask whether 'fast' refers to launch speed or measurable performance targets.",
    ),
    VagueTermRule(
        pattern=r"\beasy\b",
        category="design_direction",
        title="Ease of use",
        reason='"easy" does not specify target user flows or complexity constraints',
        clarification_needed="Ask which user tasks must be prioritized and simplified.",
    ),
    VagueTermRule(
        pattern=r"\buser[-\s]friendly\b",
        category="design_direction",
        title="Usability expectation",
        reason='"user-friendly" does not specify target users, workflows, or accessibility needs',
        clarification_needed="Ask who the primary users are and what key tasks must feel effortless.",
    ),
    VagueTermRule(
        pattern=r"\bprofessional\b",
        category="design_direction",
        title="Tone and look",
        reason='"professional" is subjective and varies by industry',
        clarification_needed="Ask for brand guidelines or competitor sites that match the intended tone.",
    ),
    VagueTermRule(
        pattern=r"\bintuitive\b",
        category="design_direction",
        title="Usability expectation",
        reason='"intuitive" does not define concrete navigation or user flows',
        clarification_needed="Ask what user actions or flows are highest priority.",
    ),
    VagueTermRule(
        pattern=r"\bseamless\b",
        category="features",
        title="Integration or UX expectation",
        reason='"seamless" does not specify technical integrations, states, or edge cases',
        clarification_needed="Ask what specific systems or steps must connect together.",
    ),
    VagueTermRule(
        pattern=r"\bscalable\b",
        category="constraints",
        title="Scale constraint",
        reason='"scalable" gives no concrete user count, data volume, or traffic target',
        clarification_needed="Ask for expected launch user numbers and near-term growth targets.",
    ),
    VagueTermRule(
        pattern=r"\b(cheap|affordable|budget[-\s]friendly|low[-\s]cost|inexpensive)\b",
        category="constraints",
        title="Unspecified budget constraint",
        reason="Subjective cost term gives no numeric budget range or cap",
        clarification_needed="Ask for the client's concrete budget range or maximum cap.",
    ),
    VagueTermRule(
        pattern=r"\bhigh[-\s]performance\b",
        category="constraints",
        title="Unspecified performance constraint",
        reason='"high performance" gives no measurable latency, load-time, or concurrency target',
        clarification_needed="Ask for specific performance targets or expected concurrent usage.",
    ),
    VagueTermRule(
        pattern=r"\bsecure\b",
        category="constraints",
        title="Unspecified security constraint",
        reason='"secure" does not specify authentication, compliance, or data protection rules',
        clarification_needed="Ask whether specific security or compliance standards (HTTPS, SSO, GDPR, HIPAA) apply.",
    ),
    VagueTermRule(
        pattern=r"\ba few\b",
        category="pages",
        title="Unspecified quantity",
        reason='"a few" does not state an exact count',
        clarification_needed="Ask for the exact number and list of items or pages.",
    ),
    VagueTermRule(
        pattern=r"\bbefore the holidays\b",
        category="deadline",
        title="Holiday deadline",
        reason='"before the holidays" does not name a specific holiday or calendar date',
        clarification_needed="Ask which exact holiday and final launch date they mean.",
    ),
    VagueTermRule(
        pattern=r"\bbefore our [a-z0-9\s-]{1,20}?launch\b",
        category="deadline",
        title="Launch milestone",
        reason="Launch window mentioned without a specific calendar date",
        clarification_needed="Ask for the exact calendar date of the launch.",
    ),
]


def detect_vague_terms(normalized_text: str) -> tuple[list[VagueTermHit], list[VagueTermRule]]:
    """Scan normalized text for vague terms independent of the LLM."""
    hits: list[VagueTermHit] = []
    matched_rules: list[VagueTermRule] = []
    seen_spans: set[tuple[int, int]] = set()

    for rule in VAGUE_TERM_RULES:
        for match in re.finditer(rule.pattern, normalized_text, flags=re.IGNORECASE):
            span = (match.start(), match.end())
            if span in seen_spans:
                continue
            seen_spans.add(span)
            exact_phrase = normalized_text[match.start() : match.end()]
            hits.append(
                VagueTermHit(
                    phrase=exact_phrase,
                    start=match.start(),
                    end=match.end(),
                    reason=rule.reason,
                    clarification_needed=rule.clarification_needed,
                )
            )
            matched_rules.append(rule)

    combined = sorted(zip(hits, matched_rules), key=lambda pair: pair[0].start)
    if not combined:
        return [], []
    sorted_hits, sorted_rules = zip(*combined)
    return list(sorted_hits), list(sorted_rules)