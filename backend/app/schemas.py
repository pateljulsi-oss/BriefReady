from typing import Literal
from pydantic import BaseModel, Field

DecisionCategory = Literal[
    "project_type",
    "pages",
    "features",
    "content",
    "design_direction",
    "deadline",
    "constraints",
    "responsibilities",
    "definition_of_done",
]

FindingStatus = Literal["confirmed", "unclear", "missing"]
Priority = Literal["high", "medium", "low"]
ClarificationStatus = Literal[
    "awaiting_answer",
    "answer_received_unresolved",
    "needs_clarification",
    "decision_confirmed",
]

CATEGORY_LABELS: dict[DecisionCategory, str] = {
    "project_type": "Project type",
    "pages": "Pages",
    "features": "Features",
    "content": "Content",
    "design_direction": "Design direction",
    "deadline": "Deadline",
    "constraints": "Constraints",
    "responsibilities": "Responsibilities",
    "definition_of_done": "Definition of done",
}

ALL_CATEGORIES: list[DecisionCategory] = [
    "project_type",
    "pages",
    "features",
    "content",
    "design_direction",
    "deadline",
    "constraints",
    "responsibilities",
    "definition_of_done",
]


class AnalyzeRequest(BaseModel):
    request: str = Field(..., description="Original client project request text")
    demo_mode: bool = Field(
        default=False,
        description="Explicitly run deterministic demo analysis without calling Gemini",
    )


class LLMExtractionItem(BaseModel):
    category: DecisionCategory
    title: str = Field(..., min_length=1, max_length=120)
    description: str = Field(..., min_length=1, max_length=400)
    status: Literal["confirmed", "unclear"]
    evidence_quote: str = Field(..., min_length=1, max_length=500)
    reason: str | None = Field(default=None, max_length=300)


class LLMExtractionResponse(BaseModel):
    items: list[LLMExtractionItem] = Field(default_factory=list)


class EvidenceSpan(BaseModel):
    quote: str
    start: int
    end: int
    verified: bool
    claim_supported: bool = True
    support_reason: str | None = None


class Finding(BaseModel):
    id: str
    status: FindingStatus
    title: str
    description: str
    category: DecisionCategory
    category_label: str
    priority: Priority
    evidence: EvidenceSpan | None = None
    reason: str | None = None
    related_question_id: str | None = None
    related_question_text: str | None = None
    downgraded: bool = False
    user_answer: str | None = None
    resolved_by_user: bool = False


class VagueTermHit(BaseModel):
    phrase: str
    start: int
    end: int
    reason: str
    clarification_needed: str


class ClarificationHistoryEntry(BaseModel):
    timestamp: str
    answer: str
    status: ClarificationStatus
    note: str | None = None
    follow_up_question: str | None = None


class ClarificationQuestion(BaseModel):
    id: str
    question: str
    reason: str
    finding_ids: list[str]
    category: DecisionCategory
    priority: Priority
    answer: str = ""
    resolved: bool = False
    clarification_status: ClarificationStatus = "awaiting_answer"
    clarification_note: str | None = None
    follow_up_question: str | None = None
    is_incomplete: bool = False
    is_contradictory: bool = False
    parent_question_id: str | None = None
    target_missing_parts: list[str] = Field(default_factory=list)
    unresolved_parts: list[str] = Field(default_factory=list)
    follow_up_seq: int = 0
    history: list[ClarificationHistoryEntry] = Field(default_factory=list)


class ClarifyEvaluateRequest(BaseModel):
    question_id: str = Field(..., min_length=1, max_length=40)
    question: str = Field(..., min_length=1, max_length=600)
    category: DecisionCategory
    answer: str = Field(default="", max_length=2000)
    confirmed_items: list[str] = Field(default_factory=list)
    confirmed_answers: dict[str, str] = Field(default_factory=dict)
    parent_question: str | None = None
    parent_answer: str | None = None
    target_missing_parts: list[str] = Field(default_factory=list)


class ClarifyEvaluateResponse(BaseModel):
    status: ClarificationStatus
    can_confirm: bool
    is_incomplete: bool = False
    is_contradictory: bool = False
    reason: str | None = None
    follow_up_question: str | None = None
    missing_parts: list[str] = Field(default_factory=list)
    contradicts_with: list[str] = Field(default_factory=list)


class BriefField(BaseModel):
    key: str
    label: str
    value: str
    is_confirmed: bool
    source_finding_ids: list[str] = Field(default_factory=list)
    asked_in_question_ids: list[str] = Field(default_factory=list)
    client_hint: str | None = None
    edited_by_user: bool = False
    answered_by_question_id: str | None = None


class DeliverableItem(BaseModel):
    id: str
    text: str
    finding_id: str | None = None
    quote: str | None = None
    is_confirmed: bool = True
    completed: bool = False


class CategoryCompleteness(BaseModel):
    category: DecisionCategory
    label: str
    resolved: bool
    finding_ids: list[str] = Field(default_factory=list)
    question_ids: list[str] = Field(default_factory=list)


class CompletenessInfo(BaseModel):
    resolved_count: int
    total_count: int
    explanation: str
    categories: list[CategoryCompleteness]


class EvidenceStats(BaseModel):
    total_quotes: int
    verified_quotes: int
    downgraded_count: int


class StageTimings(BaseModel):
    prep_ms: int
    model_api_ms: int
    parse_validate_ms: int
    rules_and_brief_ms: int
    total_backend_ms: int
    model_used: str
    attempts: int


class AnalyzeResponse(BaseModel):
    original_request: str
    normalized_request: str
    is_demo: bool
    mode_label: str
    warnings: list[str] = Field(default_factory=list)
    confirmed: list[Finding] = Field(default_factory=list)
    unclear: list[Finding] = Field(default_factory=list)
    missing: list[Finding] = Field(default_factory=list)
    vague_terms: list[VagueTermHit] = Field(default_factory=list)
    questions: list[ClarificationQuestion] = Field(default_factory=list)
    brief_fields: list[BriefField] = Field(default_factory=list)
    deliverables: list[DeliverableItem] = Field(default_factory=list)
    completeness: CompletenessInfo
    evidence_stats: EvidenceStats
    timings: StageTimings | None = None


class BriefExportRequest(BaseModel):
    original_request: str = Field(..., min_length=1, max_length=20000)
    mode_label: str = Field(default="BriefReady Analysis", max_length=120)
    resolved_count: int = Field(default=0, ge=0, le=20)
    total_count: int = Field(default=9, ge=1, le=20)
    version_label: str | None = Field(default=None, max_length=40)
    confirmed: list[Finding] = Field(default_factory=list, max_length=100)
    unclear: list[Finding] = Field(default_factory=list, max_length=100)
    missing: list[Finding] = Field(default_factory=list, max_length=100)
    questions: list[ClarificationQuestion] = Field(default_factory=list, max_length=100)
    brief_fields: list[BriefField] = Field(default_factory=list, max_length=30)
    deliverables: list[DeliverableItem] = Field(default_factory=list, max_length=100)