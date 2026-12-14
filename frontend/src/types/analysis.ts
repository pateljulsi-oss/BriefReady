export type DecisionCategory =
  | 'project_type'
  | 'pages'
  | 'features'
  | 'content'
  | 'design_direction'
  | 'deadline'
  | 'constraints'
  | 'responsibilities'
  | 'definition_of_done';

export type FindingStatus = 'confirmed' | 'unclear' | 'missing';

export type Priority = 'high' | 'medium' | 'low';

export type ClarificationStatus =
  | 'awaiting_answer'
  | 'answer_received_unresolved'
  | 'needs_clarification'
  | 'decision_confirmed';

export interface EvidenceSpan {
  quote: string;
  start: number;
  end: number;
  verified: boolean;
  claim_supported?: boolean;
  support_reason?: string | null;
}

export interface Finding {
  id: string;
  status: FindingStatus;
  title: string;
  description: string;
  category: DecisionCategory;
  category_label: string;
  priority: Priority;
  evidence: EvidenceSpan | null;
  reason: string | null;
  related_question_id: string | null;
  related_question_text: string | null;
  downgraded: boolean;
  user_answer?: string | null;
  resolved_by_user?: boolean;
}

export interface VagueTermHit {
  phrase: string;
  start: number;
  end: number;
  reason: string;
  clarification_needed: string;
}

export interface ClarificationHistoryEntry {
  timestamp: string;
  answer: string;
  status: ClarificationStatus;
  note?: string | null;
  follow_up_question?: string | null;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  reason: string;
  finding_ids: string[];
  category: DecisionCategory;
  priority: Priority;
  answer: string;
  resolved: boolean;
  clarification_status?: ClarificationStatus;
  clarification_note?: string | null;
  follow_up_question?: string | null;
  is_incomplete?: boolean;
  is_contradictory?: boolean;
  parent_question_id?: string | null;
  target_missing_parts?: string[];
  unresolved_parts?: string[];
  follow_up_seq?: number;
  history?: ClarificationHistoryEntry[];
}

export interface ClarifyEvaluateRequestPayload {
  question_id: string;
  question: string;
  category: DecisionCategory;
  answer: string;
  confirmed_items: string[];
  confirmed_answers: Record<string, string>;
  parent_question?: string | null;
  parent_answer?: string | null;
  target_missing_parts?: string[];
}

export interface ClarifyEvaluateResponsePayload {
  status: ClarificationStatus;
  can_confirm: boolean;
  is_incomplete: boolean;
  is_contradictory: boolean;
  reason: string | null;
  follow_up_question: string | null;
  missing_parts: string[];
  contradicts_with: string[];
}

export interface BriefField {
  key: string;
  label: string;
  value: string;
  is_confirmed: boolean;
  source_finding_ids: string[];
  asked_in_question_ids: string[];
  client_hint: string | null;
  edited_by_user: boolean;
  answered_by_question_id?: string | null;
  confirmed_question_answers?: Record<string, string>;
}

export interface DeliverableItem {
  id: string;
  text: string;
  finding_id: string | null;
  quote: string | null;
  is_confirmed: boolean;
  completed: boolean;
}

export interface CategoryCompleteness {
  category: DecisionCategory;
  label: string;
  resolved: boolean;
  finding_ids: string[];
  question_ids: string[];
}

export interface CompletenessInfo {
  resolved_count: number;
  total_count: number;
  explanation: string;
  categories: CategoryCompleteness[];
}

export interface EvidenceStats {
  total_quotes: number;
  verified_quotes: number;
  downgraded_count: number;
}

export interface StageTimings {
  prep_ms: number;
  model_api_ms: number;
  parse_validate_ms: number;
  rules_and_brief_ms: number;
  total_backend_ms: number;
  model_used: string;
  attempts: number;
}

export interface AnalyzeResponse {
  original_request: string;
  normalized_request: string;
  is_demo: boolean;
  mode_label: string;
  warnings: string[];
  confirmed: Finding[];
  unclear: Finding[];
  missing: Finding[];
  vague_terms: VagueTermHit[];
  questions: ClarificationQuestion[];
  brief_fields: BriefField[];
  deliverables: DeliverableItem[];
  completeness: CompletenessInfo;
  evidence_stats: EvidenceStats;
  timings?: StageTimings | null;
}

export type AppStep = 'paste' | 'review' | 'copy';

export type ScopeChangeType =
  | 'added'
  | 'changed'
  | 'conflict'
  | 'potential_removal'
  | 'needs_review';

export type AcceptedScopeChangeType = Exclude<ScopeChangeType, 'needs_review'>;

export type ScopeBaselineSource =
  | 'confirmed_finding'
  | 'clarification_confirmed'
  | 'brief_edit'
  | 'deliverable';

export interface ScopeBaselineItem {
  id: string;
  title: string;
  category: DecisionCategory;
  category_label: string;
  source: ScopeBaselineSource;
  quote?: string | null;
}

export interface ScopeCompareRequestPayload {
  baseline_items: ScopeBaselineItem[];
  new_message: string;
}

export interface ScopeEvidenceSpan {
  quote: string;
  start: number;
  end: number;
  verified: boolean;
}

export interface DetectedScopeChange {
  id: string;
  change_type: ScopeChangeType;
  title: string;
  description: string;
  category: DecisionCategory;
  category_label: string;
  evidence: ScopeEvidenceSpan;
  related_baseline_id: string | null;
  related_baseline_title: string | null;
  reason: string;
  needs_human_review: boolean;
  can_accept_as_confirmed: boolean;
}

export interface ScopeUnchangedMatch {
  quote: string;
  related_baseline_id: string;
  related_baseline_title: string;
  note: string;
}

export interface ScopeCompareResponsePayload {
  new_message: string;
  normalized_message: string;
  baseline_count: number;
  changes: DetectedScopeChange[];
  unchanged_matches: ScopeUnchangedMatch[];
  summary: string;
  warnings: string[];
}

export type ScopeReviewStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'kept_for_clarification';

export interface AcceptedScopeChangeRecord {
  recordId: string;
  change: DetectedScopeChange;
  sourceMessage: string;
  acceptedAt: string;
  reviewStatus: 'accepted';
}

export interface ScopeChangeSessionState {
  newMessage: string;
  result: ScopeCompareResponsePayload | null;
  reviewDecisions: Record<string, ScopeReviewStatus>;
  supersededBaselineIds: string[];
  acceptedChanges?: AcceptedScopeChangeRecord[];
  lastComparedAt: string | null;
}

// --- Scope Impact Analysis & Client Approval Contracts ---

export type EffortUnit = 'hours' | 'working_days';

export type ApprovalStatus =
  | 'draft'
  | 'awaiting_client_approval'
  | 'approved'
  | 'rejected'
  | 'revision_requested';

export type ImpactValueSource =
  | 'user_entered'
  | 'system_calculated'
  | 'not_provided';

export interface ScopeImpactAssessment {
  projectName: string;
  currency: string;
  originalBudgetInput: string;
  additionalCostInput: string;
  effortUnit: EffortUnit;
  originalEffortInput: string;
  additionalEffortInput: string;
  originalDeadlineInput: string;
  revisedDeadlineInput: string;
  resourcesOrDependencies: string;
  notesAndAssumptions: string;
  updatedAt: string | null;
}

export interface ImpactValidationErrors {
  originalBudgetInput?: string;
  additionalCostInput?: string;
  originalEffortInput?: string;
  additionalEffortInput?: string;
  originalDeadlineInput?: string;
  revisedDeadlineInput?: string;
  approvalDate?: string;
}

export interface ImpactMetricDisplay {
  label: string;
  value: number | null;
  formattedValue: string;
  source: ImpactValueSource;
  sourceLabel: string;
}

export interface ImpactCalculationResult {
  isValid: boolean;
  errors: ImpactValidationErrors;
  currency: string;
  effortUnit: EffortUnit;
  originalBudget: ImpactMetricDisplay;
  additionalCost: ImpactMetricDisplay;
  revisedBudget: ImpactMetricDisplay;
  originalEffort: ImpactMetricDisplay;
  additionalEffort: ImpactMetricDisplay;
  revisedEffort: ImpactMetricDisplay;
  originalDeadline: {
    value: string;
    source: ImpactValueSource;
    sourceLabel: string;
  };
  revisedDeadline: {
    value: string;
    source: ImpactValueSource;
    sourceLabel: string;
  };
}

export interface ApprovalState {
  status: ApprovalStatus;
  approvalDate: string;
  approvalNotes: string;
  lastUpdatedAt: string | null;
}

export interface ApprovalHistoryEntry {
  id: string;
  timestamp: string;
  fromStatus: ApprovalStatus;
  toStatus: ApprovalStatus;
  changeRequestVersionId: string | null;
  changeRequestVersionLabel: string | null;
  approvalDate: string | null;
  notes: string | null;
  recordedBy: 'freelancer_manual';
}

export interface ApprovalTransitionResult {
  ok: boolean;
  error?: string;
  nextApprovalState?: ApprovalState;
  historyEntry?: ApprovalHistoryEntry;
}

export interface ChangeRequestDocument {
  projectName: string;
  createdAt: string;
  originalApprovedScope: ScopeBaselineItem[];
  newlyAcceptedChanges: DetectedScopeChange[];
  newlyAcceptedChangeRecords: AcceptedScopeChangeRecord[];
  originalDeliverables: DeliverableItem[];
  revisedDeliverables: DeliverableItem[];
  impact: ImpactCalculationResult;
  resourcesOrDependencies: string;
  notesAndAssumptions: string;
  itemsRequiringClarification: string[];
  approvalStatus: ApprovalStatus;
  approvalDate: string | null;
  approvalNotes: string | null;
  isClientApproved: boolean;
  approvalNotice: string;
}

export interface ChangeRequestRevision {
  id: string;
  versionNumber: number;
  label: string;
  createdAt: string;
  revisionNote: string;
  document: ChangeRequestDocument;
  assessmentSnapshot: ScopeImpactAssessment;
}

export interface ChangeRequestExportPayload {
  project_name: string;
  version_label: string;
  created_at: string;
  original_scope: string[];
  accepted_changes: {
    id: string;
    change_type: AcceptedScopeChangeType;
    title: string;
    category_label: string;
    source_message: string;
    evidence_quote: string;
    evidence_start: number;
    evidence_end: number;
    review_status: 'accepted';
    related_baseline_id: string | null;
    related_baseline_title: string | null;
    reason: string;
  }[];
  original_deliverables: string[];
  revised_deliverables: string[];
  currency: string;
  original_budget_amount: number | null;
  additional_cost_amount: number | null;
  original_effort_amount: number | null;
  additional_effort_amount: number | null;
  original_budget: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  additional_cost: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  revised_budget: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  original_effort: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  additional_effort: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  revised_effort: {
    label: string;
    formatted_value: string;
    source: ImpactValueSource;
    source_label: string;
  };
  original_deadline: string;
  revised_deadline: string;
  resources_or_dependencies: string;
  notes_and_assumptions: string;
  items_requiring_clarification: string[];
  approval_status: ApprovalStatus;
  approval_date: string | null;
  approval_notes: string | null;
  approval_notice: string;
}

// --- Requirement Traceability Contracts ---

export type RequirementStatus =
  | 'Confirmed'
  | 'Needs Clarification'
  | 'Unresolved'
  | 'Superseded'
  | 'Removed';

export type EvidenceVerificationStatus =
  | 'verified'
  | 'unverified_or_broken'
  | 'not_applicable';

export type RequirementReviewState = 'unreviewed' | 'reviewed';

export interface RequirementHistoryEntry {
  timestamp: string;
  event: string;
  detail: string;
}

export interface RequirementTraceabilityOverride {
  briefSectionKey?: string | null;
  deliverableIds?: string[];
  reviewState?: RequirementReviewState;
  reviewNote?: string;
  reviewedAt?: string | null;
}

export interface TraceabilityWorkspaceState {
  overrides: Record<string, RequirementTraceabilityOverride>;
}

export interface TraceabilityRecord {
  id: string;
  sourceId: string;
  sourceOrigin:
    | 'original_confirmed'
    | 'original_unclear'
    | 'original_missing'
    | 'clarification_custom'
    | 'accepted_scope_change';
  title: string;
  description: string;
  category: DecisionCategory;
  categoryLabel: string;
  status: RequirementStatus;
  evidenceQuote: string | null;
  evidenceSourceLabel: string;
  evidenceStart: number | null;
  evidenceEnd: number | null;
  evidenceStatus: EvidenceVerificationStatus;
  evidenceStatusNote: string;
  briefSectionKey: string | null;
  briefSectionLabel: string;
  briefMappingUncertain: boolean;
  deliverableIds: string[];
  deliverableLabels: string[];
  deliverableApplicable: boolean;
  clarificationQuestionIds: string[];
  acceptedScopeChangeIds: string[];
  supersededByChangeId: string | null;
  supersedesRequirementId: string | null;
  reviewState: RequirementReviewState;
  reviewNote: string;
  reviewedAt: string | null;
  history: RequirementHistoryEntry[];
  relevantVersionLabels: string[];
}

export type TraceabilityGapType =
  | 'missing_brief_section'
  | 'missing_deliverable'
  | 'needs_clarification'
  | 'superseded'
  | 'broken_evidence';

export interface TraceabilityGap {
  requirementId: string;
  requirementTitle: string;
  gapType: TraceabilityGapType;
  label: string;
  detail: string;
}

export interface TraceabilitySummaryCounts {
  total: number;
  confirmed: number;
  needsClarification: number;
  unresolved: number;
  superseded: number;
  removed: number;
}

export interface TraceabilityCoverageSummary {
  totalActive: number;
  confirmedCount: number;
  unresolvedOrClarifyingCount: number;
  bothBriefAndDeliverable: number;
  briefOnly: number;
  deliverableOnly: number;
  neither: number;
  fullyCoveredConfirmed: number;
  confirmedMappingPercent: number;
  overallScopeCoveragePercent: number;
  explanation: string;
}

export interface TraceabilityAnalysisResult {
  records: TraceabilityRecord[];
  summary: TraceabilitySummaryCounts;
  coverage: TraceabilityCoverageSummary;
  gaps: TraceabilityGap[];
}

export interface VersionFieldDiff {
  label: string;
  before: string;
  after: string;
}

// Restorable brief snapshot: deliberately kept separate from append-only
// `changeRequestVersions` and `approvalHistory`.
export interface BriefVersionSnapshot {
  id: string;
  versionNumber: number;
  label: string;
  createdAt: string;
  summary: string;
  changedFields: VersionFieldDiff[];
  resolvedCount: number;
  totalCount: number;
  projectId: string;
  requestText: string;
  analysis: AnalyzeResponse;
  unclearFindings: Finding[];
  missingFindings: Finding[];
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  scopeSession?: ScopeChangeSessionState | null;
  impactAssessment?: ScopeImpactAssessment | null;
  traceabilityState?: TraceabilityWorkspaceState | null;
}

export interface SavedDraft {
  projectId: string;
  savedAt: string;
  step: AppStep;
  reviewTab: 'findings' | 'questions' | 'brief' | 'scope' | 'impact' | 'traceability';
  requestText: string;
  analysis: AnalyzeResponse;
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  versions: BriefVersionSnapshot[];
  scopeSession?: ScopeChangeSessionState | null;
  impactAssessment?: ScopeImpactAssessment | null;
  approvalState?: ApprovalState | null;
  changeRequestVersions?: ChangeRequestRevision[];
  approvalHistory?: ApprovalHistoryEntry[];
  traceabilityState?: TraceabilityWorkspaceState | null;
}

export interface ActiveWorkspaceSnapshot {
  schemaVersion: 1;
  projectId: string;
  savedAt: string;
  view: 'home' | 'workspace';
  activeTab: 'findings' | 'questions' | 'brief' | 'scope' | 'impact' | 'traceability';
  requestText: string;
  analysis: AnalyzeResponse | null;
  unclearFindings: Finding[];
  missingFindings: Finding[];
  questions: ClarificationQuestion[];
  answerDrafts: Record<string, string>;
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  versions: BriefVersionSnapshot[];
  hasUnsavedChanges: boolean;
  scopeSession?: ScopeChangeSessionState | null;
  impactAssessment?: ScopeImpactAssessment | null;
  approvalState?: ApprovalState | null;
  changeRequestVersions?: ChangeRequestRevision[];
  approvalHistory?: ApprovalHistoryEntry[];
  traceabilityState?: TraceabilityWorkspaceState | null;
}