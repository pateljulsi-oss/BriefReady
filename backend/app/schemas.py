from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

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

BoundedShortStr = Annotated[str, Field(max_length=120)]
BoundedTextStr = Annotated[str, Field(max_length=1000)]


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
    items: list[LLMExtractionItem] = Field(default_factory=list, max_length=150)


class EvidenceSpan(BaseModel):
    quote: str = Field(..., max_length=2000)
    start: int = Field(..., ge=0)
    end: int = Field(..., ge=0)
    verified: bool
    claim_supported: bool = True
    support_reason: str | None = Field(default=None, max_length=600)


class Finding(BaseModel):
    id: str = Field(..., max_length=60)
    status: FindingStatus
    title: str = Field(..., max_length=500)
    description: str = Field(..., max_length=2000)
    category: DecisionCategory
    category_label: str = Field(..., max_length=100)
    priority: Priority
    evidence: EvidenceSpan | None = None
    reason: str | None = Field(default=None, max_length=1000)
    related_question_id: str | None = Field(default=None, max_length=60)
    related_question_text: str | None = Field(default=None, max_length=1000)
    downgraded: bool = False
    user_answer: str | None = Field(default=None, max_length=2000)
    resolved_by_user: bool = False


class VagueTermHit(BaseModel):
    phrase: str = Field(..., max_length=200)
    start: int = Field(..., ge=0)
    end: int = Field(..., ge=0)
    reason: str = Field(..., max_length=500)
    clarification_needed: str = Field(..., max_length=500)


class ClarificationHistoryEntry(BaseModel):
    timestamp: str = Field(..., max_length=80)
    answer: str = Field(..., max_length=2000)
    status: ClarificationStatus
    note: str | None = Field(default=None, max_length=1000)
    follow_up_question: str | None = Field(default=None, max_length=1000)


class ClarificationQuestion(BaseModel):
    id: str = Field(..., max_length=60)
    question: str = Field(..., max_length=1000)
    reason: str = Field(..., max_length=1000)
    finding_ids: list[BoundedShortStr] = Field(default_factory=list, max_length=50)
    category: DecisionCategory
    priority: Priority
    answer: str = Field(default="", max_length=4000)
    resolved: bool = False
    clarification_status: ClarificationStatus = "awaiting_answer"
    clarification_note: str | None = Field(default=None, max_length=1000)
    follow_up_question: str | None = Field(default=None, max_length=1000)
    is_incomplete: bool = False
    is_contradictory: bool = False
    parent_question_id: str | None = Field(default=None, max_length=60)
    target_missing_parts: list[BoundedShortStr] = Field(
        default_factory=list, max_length=20
    )
    unresolved_parts: list[BoundedShortStr] = Field(
        default_factory=list, max_length=20
    )
    follow_up_seq: int = Field(default=0, ge=0, le=1000)
    history: list[ClarificationHistoryEntry] = Field(
        default_factory=list, max_length=50
    )


class ClarifyEvaluateRequest(BaseModel):
    question_id: str = Field(..., min_length=1, max_length=40)
    question: str = Field(..., min_length=1, max_length=600)
    category: DecisionCategory
    answer: str = Field(default="", max_length=2000)
    confirmed_items: list[BoundedTextStr] = Field(
        default_factory=list, max_length=150
    )
    confirmed_answers: dict[BoundedShortStr, BoundedTextStr] = Field(
        default_factory=dict, max_length=150
    )
    parent_question: str | None = Field(default=None, max_length=600)
    parent_answer: str | None = Field(default=None, max_length=2000)
    target_missing_parts: list[BoundedShortStr] = Field(
        default_factory=list, max_length=20
    )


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
    key: str = Field(..., min_length=1, max_length=80)
    label: str = Field(..., min_length=1, max_length=120)
    value: str = Field(..., max_length=5000)
    is_confirmed: bool
    source_finding_ids: list[BoundedShortStr] = Field(
        default_factory=list, max_length=100
    )
    asked_in_question_ids: list[BoundedShortStr] = Field(
        default_factory=list, max_length=100
    )
    client_hint: str | None = Field(default=None, max_length=1000)
    edited_by_user: bool = False
    answered_by_question_id: str | None = Field(default=None, max_length=60)


class DeliverableItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=60)
    text: str = Field(..., max_length=1000)
    finding_id: str | None = Field(default=None, max_length=60)
    quote: str | None = Field(default=None, max_length=1000)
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


# --- Scope Change Detection Schemas ---

ScopeChangeType = Literal[
    "added",
    "changed",
    "conflict",
    "potential_removal",
    "needs_review",
]


class ScopeBaselineItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=60)
    title: str = Field(..., min_length=1, max_length=240)
    category: DecisionCategory
    category_label: str = Field(..., min_length=1, max_length=80)
    source: Literal[
        "confirmed_finding",
        "clarification_confirmed",
        "brief_edit",
        "deliverable",
    ] = "confirmed_finding"
    quote: str | None = Field(default=None, max_length=600)


class ScopeCompareRequest(BaseModel):
    baseline_items: list[ScopeBaselineItem] = Field(
        default_factory=list, max_length=150
    )
    new_message: str = Field(
        ..., description="Latest client message to compare against confirmed scope"
    )


class ScopeEvidenceSpan(BaseModel):
    quote: str
    start: int
    end: int
    verified: bool = True


class DetectedScopeChange(BaseModel):
    id: str
    change_type: ScopeChangeType
    title: str
    description: str
    category: DecisionCategory
    category_label: str
    evidence: ScopeEvidenceSpan
    related_baseline_id: str | None = None
    related_baseline_title: str | None = None
    reason: str
    needs_human_review: bool = True
    can_accept_as_confirmed: bool = True


class ScopeUnchangedMatch(BaseModel):
    quote: str
    related_baseline_id: str
    related_baseline_title: str
    note: str


class ScopeCompareResponse(BaseModel):
    new_message: str
    normalized_message: str
    baseline_count: int
    changes: list[DetectedScopeChange] = Field(default_factory=list)
    unchanged_matches: list[ScopeUnchangedMatch] = Field(default_factory=list)
    summary: str
    warnings: list[str] = Field(default_factory=list)


# --- Scope Impact & Change Request Export Schemas ---

ApprovalStatus = Literal[
    "draft",
    "awaiting_client_approval",
    "approved",
    "rejected",
    "revision_requested",
]

ImpactValueSource = Literal[
    "user_entered",
    "system_calculated",
    "not_provided",
]


class ChangeRequestMetricItem(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    formatted_value: str = Field(..., min_length=1, max_length=160)
    source: ImpactValueSource
    source_label: str = Field(..., min_length=1, max_length=160)


class ChangeRequestAcceptedChange(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    change_type: Literal["added", "changed", "conflict", "potential_removal"]
    title: str = Field(..., min_length=1, max_length=240)
    category_label: str = Field(..., min_length=1, max_length=80)
    source_message: str = Field(..., min_length=1, max_length=6000)
    evidence_quote: str = Field(..., min_length=1, max_length=600)
    evidence_start: int = Field(..., ge=0)
    evidence_end: int = Field(..., gt=0)
    review_status: Literal["accepted"]
    related_baseline_id: str | None = Field(default=None, max_length=60)
    related_baseline_title: str | None = Field(default=None, max_length=240)
    reason: str = Field(..., min_length=1, max_length=500)

    @model_validator(mode="after")
    def validate_exact_evidence_span(self) -> "ChangeRequestAcceptedChange":
        if not self.source_message.strip():
            raise ValueError("source_message cannot be empty or whitespace.")
        if not self.evidence_quote.strip():
            raise ValueError("evidence_quote cannot be empty or whitespace.")
        if self.evidence_start >= self.evidence_end:
            raise ValueError("evidence_start must be strictly less than evidence_end.")
        if self.evidence_end > len(self.source_message):
            raise ValueError("evidence_end exceeds source_message length.")
        if (
            self.source_message[self.evidence_start : self.evidence_end]
            != self.evidence_quote
        ):
            raise ValueError(
                "evidence_quote does not exactly match source_message at [evidence_start:evidence_end]."
            )
        return self


class ChangeRequestExportRequest(BaseModel):
    project_name: str = Field(default="Not provided", min_length=1, max_length=200)
    version_label: str = Field(default="CR-v1", min_length=1, max_length=40)
    created_at: str = Field(..., min_length=1, max_length=60)
    original_scope: list[BoundedTextStr] = Field(
        default_factory=list, max_length=150
    )
    accepted_changes: list[ChangeRequestAcceptedChange] = Field(
        default_factory=list, max_length=150
    )
    original_deliverables: list[BoundedTextStr] = Field(
        default_factory=list, max_length=150
    )
    revised_deliverables: list[BoundedTextStr] = Field(
        default_factory=list, max_length=150
    )
    currency: str = Field(default="", max_length=16)
    original_budget_amount: float | None = Field(
        default=None, ge=0, le=1e12, allow_inf_nan=False
    )
    additional_cost_amount: float | None = Field(
        default=None, ge=0, le=1e12, allow_inf_nan=False
    )
    original_effort_amount: float | None = Field(
        default=None, ge=0, le=1e9, allow_inf_nan=False
    )
    additional_effort_amount: float | None = Field(
        default=None, ge=0, le=1e9, allow_inf_nan=False
    )
    original_budget: ChangeRequestMetricItem
    additional_cost: ChangeRequestMetricItem
    revised_budget: ChangeRequestMetricItem
    original_effort: ChangeRequestMetricItem
    additional_effort: ChangeRequestMetricItem
    revised_effort: ChangeRequestMetricItem
    original_deadline: str = Field(default="Not provided", max_length=120)
    revised_deadline: str = Field(default="Not provided", max_length=120)
    resources_or_dependencies: str = Field(default="Not provided", max_length=2000)
    notes_and_assumptions: str = Field(default="Not provided", max_length=2000)
    items_requiring_clarification: list[BoundedTextStr] = Field(
        default_factory=list, max_length=150
    )
    approval_status: ApprovalStatus = "draft"
    approval_date: str | None = Field(default=None, max_length=40)
    approval_notes: str | None = Field(default=None, max_length=1000)
    approval_notice: str = Field(
        default="Document generated for review — does not constitute client approval.",
        max_length=300,
    )