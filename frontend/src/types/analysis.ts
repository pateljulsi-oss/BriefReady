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

export interface VersionFieldDiff {
  label: string;
  before: string;
  after: string;
}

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
}

export interface SavedDraft {
  projectId: string;
  savedAt: string;
  step: AppStep;
  reviewTab: 'findings' | 'questions' | 'brief';
  requestText: string;
  analysis: AnalyzeResponse;
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  versions: BriefVersionSnapshot[];
}

export interface ActiveWorkspaceSnapshot {
  schemaVersion: 1;
  projectId: string;
  savedAt: string;
  view: 'home' | 'workspace';
  activeTab: 'findings' | 'questions' | 'brief';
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
}