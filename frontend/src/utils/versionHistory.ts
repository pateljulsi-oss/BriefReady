import type {
  AcceptedScopeChangeRecord,
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  ApprovalState,
  ApprovalStatus,
  BriefField,
  BriefVersionSnapshot,
  CategoryCompleteness,
  ChangeRequestDocument,
  ChangeRequestRevision,
  ClarificationHistoryEntry,
  ClarificationQuestion,
  ClarificationStatus,
  DecisionCategory,
  DeliverableItem,
  DetectedScopeChange,
  EvidenceSpan,
  Finding,
  FindingStatus,
  ImpactCalculationResult,
  ImpactMetricDisplay,
  ImpactValidationErrors,
  ImpactValueSource,
  Priority,
  RequirementTraceabilityOverride,
  SavedDraft,
  ScopeBaselineItem,
  ScopeBaselineSource,
  ScopeChangeSessionState,
  ScopeChangeType,
  ScopeCompareResponsePayload,
  ScopeEvidenceSpan,
  ScopeImpactAssessment,
  ScopeReviewStatus,
  ScopeUnchangedMatch,
  StageTimings,
  TraceabilityWorkspaceState,
  VagueTermHit,
  VersionFieldDiff,
} from '../types/analysis';

export type { BriefVersionSnapshot, VersionFieldDiff };

export const DRAFT_STORAGE_KEY = 'briefready_saved_draft_v1';
export const ACTIVE_WORKSPACE_STORAGE_KEY = 'briefready_active_workspace_v1';
const MAX_STORED_VERSIONS = 15;

export interface StorageOperationResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  recoveredRequestText?: string;
}

export interface VersionCandidateInput {
  projectId: string;
  summary: string;
  resolvedCount: number;
  totalCount: number;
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

const VALID_CATEGORIES = new Set<string>([
  'project_type',
  'pages',
  'features',
  'content',
  'design_direction',
  'deadline',
  'constraints',
  'responsibilities',
  'definition_of_done',
]);

const VALID_PRIORITIES = new Set<string>(['high', 'medium', 'low']);
const VALID_FINDING_STATUSES = new Set<string>([
  'confirmed',
  'unclear',
  'missing',
]);
const VALID_CLARIFY_STATUSES = new Set<string>([
  'awaiting_answer',
  'answer_received_unresolved',
  'needs_clarification',
  'decision_confirmed',
]);
const VALID_APPROVAL_STATUSES = new Set<string>([
  'draft',
  'awaiting_client_approval',
  'approved',
  'rejected',
  'revision_requested',
]);
const VALID_SCOPE_CHANGE_TYPES = new Set<string>([
  'added',
  'changed',
  'conflict',
  'potential_removal',
  'needs_review',
]);
const VALID_SCOPE_REVIEW_STATUSES = new Set<string>([
  'pending',
  'accepted',
  'rejected',
  'kept_for_clarification',
]);
const VALID_BASELINE_SOURCES = new Set<string>([
  'confirmed_finding',
  'clarification_confirmed',
  'brief_edit',
  'deliverable',
]);
const VALID_IMPACT_SOURCES = new Set<string>([
  'user_entered',
  'system_calculated',
  'not_provided',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function buildImpactSignature(impact?: ScopeImpactAssessment | null) {
  if (!impact) return null;
  return {
    projectName: impact.projectName.trim(),
    currency: impact.currency.trim(),
    originalBudgetInput: impact.originalBudgetInput.trim(),
    additionalCostInput: impact.additionalCostInput.trim(),
    effortUnit: impact.effortUnit,
    originalEffortInput: impact.originalEffortInput.trim(),
    additionalEffortInput: impact.additionalEffortInput.trim(),
    originalDeadlineInput: impact.originalDeadlineInput.trim(),
    revisedDeadlineInput: impact.revisedDeadlineInput.trim(),
    resourcesOrDependencies: impact.resourcesOrDependencies.trim(),
    notesAndAssumptions: impact.notesAndAssumptions.trim(),
  };
}

function buildTraceabilitySignature(
  traceability?: TraceabilityWorkspaceState | null
) {
  const overrides = traceability?.overrides ?? {};
  const keys = Object.keys(overrides).sort();
  if (keys.length === 0) return null;
  return keys.map((reqId) => {
    const ov = overrides[reqId];
    return {
      reqId,
      briefSectionKey: ov.briefSectionKey ?? undefined,
      deliverableIds: ov.deliverableIds
        ? [...ov.deliverableIds].sort()
        : undefined,
      reviewState: ov.reviewState ?? 'unreviewed',
      reviewNote: (ov.reviewNote ?? '').trim(),
    };
  });
}

export function createProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `proj_${Date.now()}_${rand}`;
}

function buildStateFingerprint(input: {
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  questions: ClarificationQuestion[];
  impactAssessment?: ScopeImpactAssessment | null;
  traceabilityState?: TraceabilityWorkspaceState | null;
}): string {
  const briefSig = input.briefFields.map((f) => ({
    key: f.key,
    value: f.value.trim(),
    is_confirmed: f.is_confirmed,
    edited_by_user: f.edited_by_user,
    answered_by_question_id: f.answered_by_question_id ?? null,
  }));
  const delivSig = input.deliverables.map((d) => ({
    id: d.id,
    text: d.text.trim(),
    is_confirmed: d.is_confirmed,
    completed: d.completed,
  }));
  const qSig = input.questions.map((q) => ({
    id: q.id,
    question: q.question.trim(),
    answer: q.answer.trim(),
    resolved: q.resolved,
    status: q.clarification_status ?? null,
    parent_question_id: q.parent_question_id ?? null,
  }));
  const impactSig = buildImpactSignature(input.impactAssessment);
  const traceSig = buildTraceabilitySignature(input.traceabilityState);
  return JSON.stringify({ briefSig, delivSig, qSig, impactSig, traceSig });
}

export function computeVersionDiff(
  previous: BriefVersionSnapshot | null,
  nextBriefFields: BriefField[],
  nextDeliverables: DeliverableItem[],
  nextQuestions: ClarificationQuestion[],
  nextImpactAssessment?: ScopeImpactAssessment | null,
  nextTraceabilityState?: TraceabilityWorkspaceState | null
): VersionFieldDiff[] {
  if (!previous) return [];

  const diffs: VersionFieldDiff[] = [];
  const prevBriefMap = new Map(previous.briefFields.map((f) => [f.key, f]));

  for (const field of nextBriefFields) {
    if (field.key === 'unresolved_decisions') continue;
    const prevField = prevBriefMap.get(field.key);
    const prevVal = prevField?.value.trim() || 'To be confirmed';
    const nextVal = field.value.trim() || 'To be confirmed';
    if (prevVal !== nextVal) {
      diffs.push({
        label: field.label,
        before: prevVal,
        after: nextVal,
      });
    }
  }

  const prevDelivStr = previous.deliverables
    .filter((d) => d.is_confirmed)
    .map((d) => `${d.completed ? '[x]' : '[ ]'} ${d.text}`)
    .join('; ');
  const nextDelivStr = nextDeliverables
    .filter((d) => d.is_confirmed)
    .map((d) => `${d.completed ? '[x]' : '[ ]'} ${d.text}`)
    .join('; ');
  if (prevDelivStr !== nextDelivStr) {
    diffs.push({
      label: 'Deliverables checklist',
      before: prevDelivStr || 'None',
      after: nextDelivStr || 'None',
    });
  }

  const prevConfirmedQ = previous.questions
    .filter((q) => q.resolved)
    .map((q) => `${q.id}: ${q.answer}`)
    .join('; ');
  const nextConfirmedQ = nextQuestions
    .filter((q) => q.resolved)
    .map((q) => `${q.id}: ${q.answer}`)
    .join('; ');
  if (prevConfirmedQ !== nextConfirmedQ) {
    diffs.push({
      label: 'Confirmed question answers',
      before: prevConfirmedQ || 'None',
      after: nextConfirmedQ || 'None',
    });
  }

  const prevImpact = buildImpactSignature(previous.impactAssessment);
  const nextImpact = buildImpactSignature(nextImpactAssessment);
  if (prevImpact || nextImpact) {
    const impactFields: {
      key: keyof NonNullable<typeof nextImpact>;
      label: string;
    }[] = [
      { key: 'originalBudgetInput', label: 'Impact: Original budget' },
      { key: 'additionalCostInput', label: 'Impact: Additional cost' },
      { key: 'originalEffortInput', label: 'Impact: Original effort' },
      { key: 'additionalEffortInput', label: 'Impact: Additional effort' },
      { key: 'revisedDeadlineInput', label: 'Impact: Revised deadline' },
    ];
    for (const item of impactFields) {
      const beforeVal = (prevImpact?.[item.key] as string) || 'Not provided';
      const afterVal = (nextImpact?.[item.key] as string) || 'Not provided';
      if (beforeVal !== afterVal) {
        diffs.push({
          label: item.label,
          before: beforeVal,
          after: afterVal,
        });
      }
    }
  }

  const prevTrace = JSON.stringify(
    buildTraceabilitySignature(previous.traceabilityState)
  );
  const nextTrace = JSON.stringify(
    buildTraceabilitySignature(nextTraceabilityState)
  );
  if (prevTrace !== nextTrace) {
    const prevCount = Object.keys(
      previous.traceabilityState?.overrides ?? {}
    ).length;
    const nextCount = Object.keys(nextTraceabilityState?.overrides ?? {}).length;
    diffs.push({
      label: 'Requirement traceability mappings & reviews',
      before: `${prevCount} customized requirement(s)`,
      after: `${nextCount} customized requirement(s)`,
    });
  }

  return diffs;
}

export function recordMeaningfulVersion(
  existing: BriefVersionSnapshot[],
  candidate: VersionCandidateInput
): { versions: BriefVersionSnapshot[]; created: boolean } {
  const sameProjectVersions = existing.filter(
    (v) => !v.projectId || v.projectId === candidate.projectId
  );
  const latest =
    sameProjectVersions.length > 0
      ? sameProjectVersions[sameProjectVersions.length - 1]
      : null;

  if (
    latest &&
    latest.requestText === candidate.requestText &&
    buildStateFingerprint(latest) === buildStateFingerprint(candidate)
  ) {
    return { versions: sameProjectVersions, created: false };
  }

  const nextNum =
    sameProjectVersions.length > 0
      ? Math.max(...sameProjectVersions.map((v) => v.versionNumber)) + 1
      : 1;

  const changedFields =
    latest && latest.requestText === candidate.requestText
      ? computeVersionDiff(
          latest,
          candidate.briefFields,
          candidate.deliverables,
          candidate.questions,
          candidate.impactAssessment,
          candidate.traceabilityState
        )
      : [];

  const snapshot: BriefVersionSnapshot = {
    id: `v${nextNum}`,
    versionNumber: nextNum,
    label: `v${nextNum}`,
    createdAt: new Date().toISOString(),
    summary: candidate.summary,
    changedFields,
    resolvedCount: candidate.resolvedCount,
    totalCount: candidate.totalCount,
    projectId: candidate.projectId,
    requestText: candidate.requestText,
    analysis: JSON.parse(JSON.stringify(candidate.analysis)) as AnalyzeResponse,
    unclearFindings: JSON.parse(
      JSON.stringify(candidate.unclearFindings)
    ) as Finding[],
    missingFindings: JSON.parse(
      JSON.stringify(candidate.missingFindings)
    ) as Finding[],
    questions: JSON.parse(
      JSON.stringify(candidate.questions)
    ) as ClarificationQuestion[],
    briefFields: JSON.parse(
      JSON.stringify(candidate.briefFields)
    ) as BriefField[],
    deliverables: JSON.parse(
      JSON.stringify(candidate.deliverables)
    ) as DeliverableItem[],
    scopeSession: candidate.scopeSession
      ? (JSON.parse(
          JSON.stringify(candidate.scopeSession)
        ) as ScopeChangeSessionState)
      : null,
    impactAssessment: candidate.impactAssessment
      ? (JSON.parse(
          JSON.stringify(candidate.impactAssessment)
        ) as ScopeImpactAssessment)
      : null,
    traceabilityState: candidate.traceabilityState
      ? (JSON.parse(
          JSON.stringify(candidate.traceabilityState)
        ) as TraceabilityWorkspaceState)
      : null,
  };

  const nextList = [...sameProjectVersions, snapshot].slice(
    -MAX_STORED_VERSIONS
  );
  return { versions: nextList, created: true };
}

function isQuotaError(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    (err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  );
}

function hydrateEvidenceSpan(raw: unknown): EvidenceSpan | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.quote !== 'string' ||
    !isFiniteNumber(raw.start) ||
    raw.start < 0 ||
    !isFiniteNumber(raw.end) ||
    raw.end < raw.start ||
    typeof raw.verified !== 'boolean'
  ) {
    return null;
  }
  return {
    quote: raw.quote,
    start: raw.start,
    end: raw.end,
    verified: raw.verified,
    claim_supported:
      typeof raw.claim_supported === 'boolean' ? raw.claim_supported : true,
    support_reason:
      typeof raw.support_reason === 'string' || raw.support_reason === null
        ? raw.support_reason
        : null,
  };
}

function hydrateFindingList(raw: unknown): { items: Finding[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: Finding[] = [];
  let dropped = 0;

  for (const entry of raw) {
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      typeof entry.title !== 'string' ||
      typeof entry.category !== 'string' ||
      !VALID_CATEGORIES.has(entry.category) ||
      typeof entry.status !== 'string' ||
      !VALID_FINDING_STATUSES.has(entry.status)
    ) {
      dropped += 1;
      continue;
    }

    const category = entry.category as DecisionCategory;
    const status = entry.status as FindingStatus;
    const priority: Priority =
      typeof entry.priority === 'string' && VALID_PRIORITIES.has(entry.priority)
        ? (entry.priority as Priority)
        : 'medium';

    items.push({
      id: entry.id,
      status,
      title: entry.title,
      description:
        typeof entry.description === 'string' ? entry.description : entry.title,
      category,
      category_label:
        typeof entry.category_label === 'string'
          ? entry.category_label
          : category,
      priority,
      evidence: hydrateEvidenceSpan(entry.evidence),
      reason: typeof entry.reason === 'string' ? entry.reason : null,
      related_question_id:
        typeof entry.related_question_id === 'string'
          ? entry.related_question_id
          : null,
      related_question_text:
        typeof entry.related_question_text === 'string'
          ? entry.related_question_text
          : null,
      downgraded: Boolean(entry.downgraded),
      user_answer:
        typeof entry.user_answer === 'string' ? entry.user_answer : null,
      resolved_by_user: Boolean(entry.resolved_by_user),
    });
  }

  return { items, dropped };
}

function hydrateQuestionList(raw: unknown): {
  items: ClarificationQuestion[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: ClarificationQuestion[] = [];
  let dropped = 0;

  for (const entry of raw) {
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      typeof entry.question !== 'string' ||
      typeof entry.category !== 'string' ||
      !VALID_CATEGORIES.has(entry.category)
    ) {
      dropped += 1;
      continue;
    }

    const priority: Priority =
      typeof entry.priority === 'string' && VALID_PRIORITIES.has(entry.priority)
        ? (entry.priority as Priority)
        : 'medium';
    const answer = typeof entry.answer === 'string' ? entry.answer : '';
    const resolved = Boolean(entry.resolved);
    const clarStatus: ClarificationStatus =
      typeof entry.clarification_status === 'string' &&
      VALID_CLARIFY_STATUSES.has(entry.clarification_status)
        ? (entry.clarification_status as ClarificationStatus)
        : resolved && answer.trim()
          ? 'decision_confirmed'
          : answer.trim()
            ? 'answer_received_unresolved'
            : 'awaiting_answer';

    const history: ClarificationHistoryEntry[] = Array.isArray(entry.history)
      ? entry.history
          .filter(
            (h): h is Record<string, unknown> =>
              isPlainObject(h) &&
              typeof h.timestamp === 'string' &&
              typeof h.answer === 'string' &&
              typeof h.status === 'string' &&
              VALID_CLARIFY_STATUSES.has(h.status)
          )
          .map((h) => ({
            timestamp: h.timestamp as string,
            answer: h.answer as string,
            status: h.status as ClarificationStatus,
            note: typeof h.note === 'string' ? h.note : null,
            follow_up_question:
              typeof h.follow_up_question === 'string'
                ? h.follow_up_question
                : null,
          }))
      : [];

    items.push({
      id: entry.id,
      question: entry.question,
      reason: typeof entry.reason === 'string' ? entry.reason : '',
      finding_ids: Array.isArray(entry.finding_ids)
        ? entry.finding_ids.filter((id): id is string => typeof id === 'string')
        : [],
      category: entry.category as DecisionCategory,
      priority,
      answer,
      resolved,
      clarification_status: clarStatus,
      clarification_note:
        typeof entry.clarification_note === 'string'
          ? entry.clarification_note
          : null,
      follow_up_question:
        typeof entry.follow_up_question === 'string'
          ? entry.follow_up_question
          : null,
      is_incomplete: Boolean(entry.is_incomplete),
      is_contradictory: Boolean(entry.is_contradictory),
      parent_question_id:
        typeof entry.parent_question_id === 'string'
          ? entry.parent_question_id
          : null,
      target_missing_parts: Array.isArray(entry.target_missing_parts)
        ? entry.target_missing_parts.filter(
            (x): x is string => typeof x === 'string'
          )
        : [],
      unresolved_parts: Array.isArray(entry.unresolved_parts)
        ? entry.unresolved_parts.filter((x): x is string => typeof x === 'string')
        : [],
      follow_up_seq: isFiniteNumber(entry.follow_up_seq)
        ? entry.follow_up_seq
        : 0,
      history,
    });
  }

  return { items, dropped };
}

function hydrateBriefFieldList(raw: unknown): {
  items: BriefField[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: BriefField[] = [];
  let dropped = 0;

  for (const entry of raw) {
    if (
      !isPlainObject(entry) ||
      typeof entry.key !== 'string' ||
      !entry.key ||
      typeof entry.label !== 'string'
    ) {
      dropped += 1;
      continue;
    }

    const confirmedMap: Record<string, string> | undefined = isPlainObject(
      entry.confirmed_question_answers
    )
      ? Object.fromEntries(
          Object.entries(entry.confirmed_question_answers).filter(
            (pair): pair is [string, string] => typeof pair[1] === 'string'
          )
        )
      : undefined;

    items.push({
      key: entry.key,
      label: entry.label,
      value: typeof entry.value === 'string' ? entry.value : 'To be confirmed',
      is_confirmed: Boolean(entry.is_confirmed),
      source_finding_ids: Array.isArray(entry.source_finding_ids)
        ? entry.source_finding_ids.filter(
            (id): id is string => typeof id === 'string'
          )
        : [],
      asked_in_question_ids: Array.isArray(entry.asked_in_question_ids)
        ? entry.asked_in_question_ids.filter(
            (id): id is string => typeof id === 'string'
          )
        : [],
      client_hint:
        typeof entry.client_hint === 'string' ? entry.client_hint : null,
      edited_by_user: Boolean(entry.edited_by_user),
      answered_by_question_id:
        typeof entry.answered_by_question_id === 'string'
          ? entry.answered_by_question_id
          : null,
      ...(confirmedMap ? { confirmed_question_answers: confirmedMap } : {}),
    });
  }

  return { items, dropped };
}

function hydrateDeliverableList(raw: unknown): {
  items: DeliverableItem[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: DeliverableItem[] = [];
  let dropped = 0;

  for (const entry of raw) {
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      typeof entry.text !== 'string'
    ) {
      dropped += 1;
      continue;
    }

    items.push({
      id: entry.id,
      text: entry.text,
      finding_id:
        typeof entry.finding_id === 'string' ? entry.finding_id : null,
      quote: typeof entry.quote === 'string' ? entry.quote : null,
      is_confirmed:
        typeof entry.is_confirmed === 'boolean' ? entry.is_confirmed : true,
      completed: Boolean(entry.completed),
    });
  }

  return { items, dropped };
}

function hydrateVagueTerms(raw: unknown): {
  items: VagueTermHit[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: VagueTermHit[] = [];
  let dropped = 0;

  for (const vt of raw) {
    if (
      !isPlainObject(vt) ||
      typeof vt.phrase !== 'string' ||
      !isFiniteNumber(vt.start) ||
      vt.start < 0 ||
      !isFiniteNumber(vt.end) ||
      vt.end < vt.start ||
      typeof vt.reason !== 'string' ||
      typeof vt.clarification_needed !== 'string'
    ) {
      dropped += 1;
      continue;
    }
    items.push({
      phrase: vt.phrase,
      start: vt.start,
      end: vt.end,
      reason: vt.reason,
      clarification_needed: vt.clarification_needed,
    });
  }

  return { items, dropped };
}

function hydrateStageTimings(raw: unknown): StageTimings | null {
  if (!isPlainObject(raw)) return null;
  if (
    !isFiniteNumber(raw.prep_ms) ||
    !isFiniteNumber(raw.model_api_ms) ||
    !isFiniteNumber(raw.parse_validate_ms) ||
    !isFiniteNumber(raw.rules_and_brief_ms) ||
    !isFiniteNumber(raw.total_backend_ms) ||
    typeof raw.model_used !== 'string' ||
    !isFiniteNumber(raw.attempts)
  ) {
    return null;
  }
  return {
    prep_ms: raw.prep_ms,
    model_api_ms: raw.model_api_ms,
    parse_validate_ms: raw.parse_validate_ms,
    rules_and_brief_ms: raw.rules_and_brief_ms,
    total_backend_ms: raw.total_backend_ms,
    model_used: raw.model_used,
    attempts: raw.attempts,
  };
}

function hydrateAnalysis(raw: unknown): {
  analysis: AnalyzeResponse | null;
  droppedNested: number;
} {
  if (!isPlainObject(raw)) return { analysis: null, droppedNested: 0 };
  if (
    typeof raw.original_request !== 'string' ||
    !Array.isArray(raw.confirmed) ||
    !Array.isArray(raw.unclear) ||
    !Array.isArray(raw.missing) ||
    !isPlainObject(raw.completeness) ||
    !isPlainObject(raw.evidence_stats)
  ) {
    return { analysis: null, droppedNested: 0 };
  }

  const compRaw = raw.completeness;
  if (
    (compRaw.categories !== undefined && !Array.isArray(compRaw.categories)) ||
    (compRaw.resolved_count !== undefined &&
      !isFiniteNumber(compRaw.resolved_count)) ||
    (compRaw.total_count !== undefined &&
      (!isFiniteNumber(compRaw.total_count) || compRaw.total_count <= 0))
  ) {
    return { analysis: null, droppedNested: 0 };
  }

  const evRaw = raw.evidence_stats;
  if (
    (evRaw.total_quotes !== undefined && !isFiniteNumber(evRaw.total_quotes)) ||
    (evRaw.verified_quotes !== undefined &&
      !isFiniteNumber(evRaw.verified_quotes)) ||
    (evRaw.downgraded_count !== undefined &&
      !isFiniteNumber(evRaw.downgraded_count))
  ) {
    return { analysis: null, droppedNested: 0 };
  }

  const confRes = hydrateFindingList(raw.confirmed);
  const uncRes = hydrateFindingList(raw.unclear);
  const missRes = hydrateFindingList(raw.missing);
  const qRes = hydrateQuestionList(raw.questions);
  const bfRes = hydrateBriefFieldList(raw.brief_fields);
  const delRes = hydrateDeliverableList(raw.deliverables);
  const vagueRes = hydrateVagueTerms(raw.vague_terms);

  let droppedCategories = 0;
  const categories: CategoryCompleteness[] = [];
  if (Array.isArray(compRaw.categories)) {
    for (const c of compRaw.categories) {
      if (
        !isPlainObject(c) ||
        typeof c.category !== 'string' ||
        !VALID_CATEGORIES.has(c.category) ||
        typeof c.label !== 'string' ||
        typeof c.resolved !== 'boolean'
      ) {
        droppedCategories += 1;
        continue;
      }
      categories.push({
        category: c.category as DecisionCategory,
        label: c.label,
        resolved: c.resolved,
        finding_ids: Array.isArray(c.finding_ids)
          ? c.finding_ids.filter((id): id is string => typeof id === 'string')
          : [],
        question_ids: Array.isArray(c.question_ids)
          ? c.question_ids.filter((id): id is string => typeof id === 'string')
          : [],
      });
    }
  }

  const analysis: AnalyzeResponse = {
    original_request: raw.original_request,
    normalized_request:
      typeof raw.normalized_request === 'string'
        ? raw.normalized_request
        : raw.original_request,
    is_demo: Boolean(raw.is_demo),
    mode_label:
      typeof raw.mode_label === 'string'
        ? raw.mode_label
        : 'BriefReady Analysis',
    warnings: Array.isArray(raw.warnings)
      ? raw.warnings.filter((w): w is string => typeof w === 'string')
      : [],
    confirmed: confRes.items,
    unclear: uncRes.items,
    missing: missRes.items,
    vague_terms: vagueRes.items,
    questions: qRes.items,
    brief_fields: bfRes.items,
    deliverables: delRes.items,
    completeness: {
      resolved_count: isFiniteNumber(compRaw.resolved_count)
        ? compRaw.resolved_count
        : 0,
      total_count: isFiniteNumber(compRaw.total_count)
        ? compRaw.total_count
        : 9,
      explanation:
        typeof compRaw.explanation === 'string' ? compRaw.explanation : '',
      categories,
    },
    evidence_stats: {
      total_quotes: isFiniteNumber(evRaw.total_quotes)
        ? evRaw.total_quotes
        : confRes.items.length + uncRes.items.length,
      verified_quotes: isFiniteNumber(evRaw.verified_quotes)
        ? evRaw.verified_quotes
        : 0,
      downgraded_count: isFiniteNumber(evRaw.downgraded_count)
        ? evRaw.downgraded_count
        : 0,
    },
    timings: hydrateStageTimings(raw.timings),
  };

  const droppedNested =
    confRes.dropped +
    uncRes.dropped +
    missRes.dropped +
    qRes.dropped +
    bfRes.dropped +
    delRes.dropped +
    vagueRes.dropped +
    droppedCategories;

  return { analysis, droppedNested };
}

function hydrateAnswerDrafts(raw: unknown): {
  drafts: Record<string, string>;
  dropped: number;
} {
  if (!isPlainObject(raw)) {
    return { drafts: {}, dropped: 0 };
  }
  const drafts: Record<string, string> = {};
  let dropped = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      drafts[key] = value;
    } else {
      dropped += 1;
    }
  }
  return { drafts, dropped };
}

function hydrateScopeEvidenceSpan(raw: unknown): ScopeEvidenceSpan | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.quote !== 'string' ||
    !isFiniteNumber(raw.start) ||
    raw.start < 0 ||
    !isFiniteNumber(raw.end) ||
    raw.end <= raw.start ||
    typeof raw.verified !== 'boolean'
  ) {
    return null;
  }
  return {
    quote: raw.quote,
    start: raw.start,
    end: raw.end,
    verified: raw.verified,
  };
}

function hydrateDetectedScopeChange(raw: unknown): DetectedScopeChange | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    !raw.id ||
    typeof raw.change_type !== 'string' ||
    !VALID_SCOPE_CHANGE_TYPES.has(raw.change_type) ||
    typeof raw.title !== 'string' ||
    typeof raw.category !== 'string' ||
    !VALID_CATEGORIES.has(raw.category)
  ) {
    return null;
  }
  const evidence = hydrateScopeEvidenceSpan(raw.evidence);
  if (!evidence) return null;

  return {
    id: raw.id,
    change_type: raw.change_type as ScopeChangeType,
    title: raw.title,
    description:
      typeof raw.description === 'string' ? raw.description : raw.title,
    category: raw.category as DecisionCategory,
    category_label:
      typeof raw.category_label === 'string'
        ? raw.category_label
        : (raw.category as string),
    evidence,
    related_baseline_id:
      typeof raw.related_baseline_id === 'string'
        ? raw.related_baseline_id
        : null,
    related_baseline_title:
      typeof raw.related_baseline_title === 'string'
        ? raw.related_baseline_title
        : null,
    reason: typeof raw.reason === 'string' ? raw.reason : '',
    needs_human_review:
      typeof raw.needs_human_review === 'boolean'
        ? raw.needs_human_review
        : true,
    can_accept_as_confirmed:
      typeof raw.can_accept_as_confirmed === 'boolean'
        ? raw.can_accept_as_confirmed
        : raw.change_type !== 'needs_review',
  };
}

function hydrateAcceptedChanges(raw: unknown): AcceptedScopeChangeRecord[] {
  if (!Array.isArray(raw)) return [];
  const items: AcceptedScopeChangeRecord[] = [];
  for (const item of raw) {
    if (
      !isPlainObject(item) ||
      typeof item.recordId !== 'string' ||
      !item.recordId ||
      typeof item.sourceMessage !== 'string' ||
      item.reviewStatus !== 'accepted'
    ) {
      continue;
    }
    const change = hydrateDetectedScopeChange(item.change);
    if (!change) continue;
    items.push({
      recordId: item.recordId,
      change,
      sourceMessage: item.sourceMessage,
      acceptedAt: typeof item.acceptedAt === 'string' ? item.acceptedAt : '',
      reviewStatus: 'accepted',
    });
  }
  return items;
}

function hydrateScopeCompareResult(
  raw: unknown
): ScopeCompareResponsePayload | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.new_message !== 'string' ||
    !Array.isArray(raw.changes)
  ) {
    return null;
  }

  const changes: DetectedScopeChange[] = [];
  for (const c of raw.changes) {
    const hydrated = hydrateDetectedScopeChange(c);
    if (hydrated) changes.push(hydrated);
  }

  const unchangedMatches: ScopeUnchangedMatch[] = Array.isArray(
    raw.unchanged_matches
  )
    ? raw.unchanged_matches
        .filter(
          (m): m is Record<string, unknown> =>
            isPlainObject(m) &&
            typeof m.quote === 'string' &&
            typeof m.related_baseline_id === 'string' &&
            typeof m.related_baseline_title === 'string'
        )
        .map((m) => ({
          quote: m.quote as string,
          related_baseline_id: m.related_baseline_id as string,
          related_baseline_title: m.related_baseline_title as string,
          note: typeof m.note === 'string' ? m.note : '',
        }))
    : [];

  return {
    new_message: raw.new_message,
    normalized_message:
      typeof raw.normalized_message === 'string'
        ? raw.normalized_message
        : raw.new_message,
    baseline_count: isFiniteNumber(raw.baseline_count) ? raw.baseline_count : 0,
    changes,
    unchanged_matches: unchangedMatches,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    warnings: Array.isArray(raw.warnings)
      ? raw.warnings.filter((w): w is string => typeof w === 'string')
      : [],
  };
}

function hydrateScopeSession(raw: unknown): ScopeChangeSessionState | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  const reviewDecisions: Record<string, ScopeReviewStatus> = {};
  if (isPlainObject(raw.reviewDecisions)) {
    for (const [k, v] of Object.entries(raw.reviewDecisions)) {
      if (typeof v === 'string' && VALID_SCOPE_REVIEW_STATUSES.has(v)) {
        reviewDecisions[k] = v as ScopeReviewStatus;
      }
    }
  }

  return {
    newMessage: typeof raw.newMessage === 'string' ? raw.newMessage : '',
    result: hydrateScopeCompareResult(raw.result),
    reviewDecisions,
    supersededBaselineIds: Array.isArray(raw.supersededBaselineIds)
      ? raw.supersededBaselineIds.filter(
          (x): x is string => typeof x === 'string'
        )
      : [],
    acceptedChanges: hydrateAcceptedChanges(raw.acceptedChanges),
    lastComparedAt:
      typeof raw.lastComparedAt === 'string' ? raw.lastComparedAt : null,
  };
}

function hydrateImpactAssessment(raw: unknown): ScopeImpactAssessment | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  return {
    projectName: typeof raw.projectName === 'string' ? raw.projectName : '',
    currency: typeof raw.currency === 'string' ? raw.currency : '',
    originalBudgetInput:
      typeof raw.originalBudgetInput === 'string'
        ? raw.originalBudgetInput
        : '',
    additionalCostInput:
      typeof raw.additionalCostInput === 'string'
        ? raw.additionalCostInput
        : '',
    effortUnit: raw.effortUnit === 'hours' ? 'hours' : 'working_days',
    originalEffortInput:
      typeof raw.originalEffortInput === 'string'
        ? raw.originalEffortInput
        : '',
    additionalEffortInput:
      typeof raw.additionalEffortInput === 'string'
        ? raw.additionalEffortInput
        : '',
    originalDeadlineInput:
      typeof raw.originalDeadlineInput === 'string'
        ? raw.originalDeadlineInput
        : '',
    revisedDeadlineInput:
      typeof raw.revisedDeadlineInput === 'string'
        ? raw.revisedDeadlineInput
        : '',
    resourcesOrDependencies:
      typeof raw.resourcesOrDependencies === 'string'
        ? raw.resourcesOrDependencies
        : '',
    notesAndAssumptions:
      typeof raw.notesAndAssumptions === 'string'
        ? raw.notesAndAssumptions
        : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function hydrateApprovalState(raw: unknown): ApprovalState | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  return {
    status:
      typeof raw.status === 'string' && VALID_APPROVAL_STATUSES.has(raw.status)
        ? (raw.status as ApprovalStatus)
        : 'draft',
    approvalDate: typeof raw.approvalDate === 'string' ? raw.approvalDate : '',
    approvalNotes:
      typeof raw.approvalNotes === 'string' ? raw.approvalNotes : '',
    lastUpdatedAt:
      typeof raw.lastUpdatedAt === 'string' ? raw.lastUpdatedAt : null,
  };
}

function hydrateApprovalHistory(raw: unknown): {
  items: ApprovalHistoryEntry[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: ApprovalHistoryEntry[] = [];
  let dropped = 0;

  for (const item of raw) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.timestamp !== 'string' ||
      typeof item.fromStatus !== 'string' ||
      !VALID_APPROVAL_STATUSES.has(item.fromStatus) ||
      typeof item.toStatus !== 'string' ||
      !VALID_APPROVAL_STATUSES.has(item.toStatus)
    ) {
      dropped += 1;
      continue;
    }

    items.push({
      id: item.id,
      timestamp: item.timestamp,
      fromStatus: item.fromStatus as ApprovalStatus,
      toStatus: item.toStatus as ApprovalStatus,
      changeRequestVersionId:
        typeof item.changeRequestVersionId === 'string'
          ? item.changeRequestVersionId
          : null,
      changeRequestVersionLabel:
        typeof item.changeRequestVersionLabel === 'string'
          ? item.changeRequestVersionLabel
          : null,
      approvalDate:
        typeof item.approvalDate === 'string' ? item.approvalDate : null,
      notes: typeof item.notes === 'string' ? item.notes : null,
      recordedBy: 'freelancer_manual',
    });
  }

  return { items, dropped };
}

function hydrateImpactMetric(
  raw: unknown,
  fallbackLabel: string
): ImpactMetricDisplay | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.formattedValue !== 'string' ||
    typeof raw.source !== 'string' ||
    !VALID_IMPACT_SOURCES.has(raw.source)
  ) {
    return null;
  }
  return {
    label: typeof raw.label === 'string' ? raw.label : fallbackLabel,
    value:
      raw.value === null || raw.value === undefined
        ? null
        : isFiniteNumber(raw.value)
          ? raw.value
          : null,
    formattedValue: raw.formattedValue,
    source: raw.source as ImpactValueSource,
    sourceLabel:
      typeof raw.sourceLabel === 'string' ? raw.sourceLabel : 'Not provided',
  };
}

function hydrateImpactCalculation(
  raw: unknown
): ImpactCalculationResult | null {
  if (!isPlainObject(raw)) return null;
  const originalBudget = hydrateImpactMetric(
    raw.originalBudget,
    'Original budget'
  );
  const additionalCost = hydrateImpactMetric(
    raw.additionalCost,
    'Additional cost'
  );
  const revisedBudget = hydrateImpactMetric(
    raw.revisedBudget,
    'Revised total budget'
  );
  const originalEffort = hydrateImpactMetric(
    raw.originalEffort,
    'Original effort'
  );
  const additionalEffort = hydrateImpactMetric(
    raw.additionalEffort,
    'Additional effort'
  );
  const revisedEffort = hydrateImpactMetric(
    raw.revisedEffort,
    'Revised total effort'
  );
  if (
    !originalBudget ||
    !additionalCost ||
    !revisedBudget ||
    !originalEffort ||
    !additionalEffort ||
    !revisedEffort
  ) {
    return null;
  }

  const hydrateDeadlineMetric = (dRaw: unknown) => {
    if (
      isPlainObject(dRaw) &&
      typeof dRaw.value === 'string' &&
      typeof dRaw.source === 'string' &&
      VALID_IMPACT_SOURCES.has(dRaw.source)
    ) {
      return {
        value: dRaw.value,
        source: dRaw.source as ImpactValueSource,
        sourceLabel:
          typeof dRaw.sourceLabel === 'string'
            ? dRaw.sourceLabel
            : 'Not provided',
      };
    }
    return {
      value: 'Not provided',
      source: 'not_provided' as ImpactValueSource,
      sourceLabel: 'Not provided',
    };
  };

  const errors: ImpactValidationErrors = {};
  if (isPlainObject(raw.errors)) {
    const errKeys: (keyof ImpactValidationErrors)[] = [
      'originalBudgetInput',
      'additionalCostInput',
      'originalEffortInput',
      'additionalEffortInput',
      'revisedDeadlineInput',
      'approvalDate',
    ];
    for (const k of errKeys) {
      if (typeof raw.errors[k] === 'string') {
        errors[k] = raw.errors[k] as string;
      }
    }
  }

  return {
    isValid: typeof raw.isValid === 'boolean' ? raw.isValid : true,
    errors,
    currency: typeof raw.currency === 'string' ? raw.currency : '',
    effortUnit: raw.effortUnit === 'hours' ? 'hours' : 'working_days',
    originalBudget,
    additionalCost,
    revisedBudget,
    originalEffort,
    additionalEffort,
    revisedEffort,
    originalDeadline: hydrateDeadlineMetric(raw.originalDeadline),
    revisedDeadline: hydrateDeadlineMetric(raw.revisedDeadline),
  };
}

function hydrateScopeBaselineList(raw: unknown): ScopeBaselineItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ScopeBaselineItem[] = [];
  for (const item of raw) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.title !== 'string' ||
      typeof item.category !== 'string' ||
      !VALID_CATEGORIES.has(item.category)
    ) {
      continue;
    }
    items.push({
      id: item.id,
      title: item.title,
      category: item.category as DecisionCategory,
      category_label:
        typeof item.category_label === 'string'
          ? item.category_label
          : (item.category as string),
      source:
        typeof item.source === 'string' && VALID_BASELINE_SOURCES.has(item.source)
          ? (item.source as ScopeBaselineSource)
          : 'confirmed_finding',
      quote: typeof item.quote === 'string' ? item.quote : null,
    });
  }
  return items;
}

function hydrateChangeRequestDocument(
  raw: unknown
): ChangeRequestDocument | null {
  if (!isPlainObject(raw)) return null;
  if (
    !Array.isArray(raw.newlyAcceptedChanges) ||
    !Array.isArray(raw.originalApprovedScope)
  ) {
    return null;
  }

  const impact = hydrateImpactCalculation(raw.impact);
  if (!impact) return null;

  const newlyAcceptedChanges: DetectedScopeChange[] = [];
  for (const ch of raw.newlyAcceptedChanges) {
    const hydrated = hydrateDetectedScopeChange(ch);
    if (hydrated) newlyAcceptedChanges.push(hydrated);
  }

  const originalDeliverables = hydrateDeliverableList(
    raw.originalDeliverables
  ).items;
  const revisedDeliverables = hydrateDeliverableList(
    raw.revisedDeliverables
  ).items;

  return {
    projectName:
      typeof raw.projectName === 'string' ? raw.projectName : 'Not provided',
    createdAt:
      typeof raw.createdAt === 'string'
        ? raw.createdAt
        : new Date().toISOString(),
    originalApprovedScope: hydrateScopeBaselineList(raw.originalApprovedScope),
    newlyAcceptedChanges,
    newlyAcceptedChangeRecords: hydrateAcceptedChanges(
      raw.newlyAcceptedChangeRecords
    ),
    originalDeliverables,
    revisedDeliverables,
    impact,
    resourcesOrDependencies:
      typeof raw.resourcesOrDependencies === 'string'
        ? raw.resourcesOrDependencies
        : 'Not provided',
    notesAndAssumptions:
      typeof raw.notesAndAssumptions === 'string'
        ? raw.notesAndAssumptions
        : 'Not provided',
    itemsRequiringClarification: Array.isArray(raw.itemsRequiringClarification)
      ? raw.itemsRequiringClarification.filter(
          (x): x is string => typeof x === 'string'
        )
      : [],
    approvalStatus:
      typeof raw.approvalStatus === 'string' &&
      VALID_APPROVAL_STATUSES.has(raw.approvalStatus)
        ? (raw.approvalStatus as ApprovalStatus)
        : 'draft',
    approvalDate:
      typeof raw.approvalDate === 'string' ? raw.approvalDate : null,
    approvalNotes:
      typeof raw.approvalNotes === 'string' ? raw.approvalNotes : null,
    isClientApproved: Boolean(raw.isClientApproved),
    approvalNotice:
      typeof raw.approvalNotice === 'string'
        ? raw.approvalNotice
        : 'Document generated for review — does not constitute client approval.',
  };
}

function hydrateChangeRequestVersions(raw: unknown): {
  items: ChangeRequestRevision[];
  dropped: number;
} {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: ChangeRequestRevision[] = [];
  let dropped = 0;

  for (const item of raw) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      !isFiniteNumber(item.versionNumber) ||
      typeof item.label !== 'string'
    ) {
      dropped += 1;
      continue;
    }

    const doc = hydrateChangeRequestDocument(item.document);
    const assessment = hydrateImpactAssessment(item.assessmentSnapshot);
    if (!doc || !assessment) {
      dropped += 1;
      continue;
    }

    items.push({
      id: item.id,
      versionNumber: item.versionNumber,
      label: item.label,
      createdAt:
        typeof item.createdAt === 'string' ? item.createdAt : doc.createdAt,
      revisionNote:
        typeof item.revisionNote === 'string' ? item.revisionNote : item.label,
      document: doc,
      assessmentSnapshot: assessment,
    });
  }

  return { items, dropped };
}

function hydrateTraceabilityState(raw: unknown): TraceabilityWorkspaceState {
  if (!isPlainObject(raw) || !isPlainObject(raw.overrides)) {
    return { overrides: {} };
  }

  const cleanOverrides: Record<string, RequirementTraceabilityOverride> = {};
  for (const [reqId, val] of Object.entries(raw.overrides)) {
    if (!isPlainObject(val)) continue;
    const cleanItem: RequirementTraceabilityOverride = {};
    if ('briefSectionKey' in val) {
      cleanItem.briefSectionKey =
        typeof val.briefSectionKey === 'string' || val.briefSectionKey === null
          ? val.briefSectionKey
          : undefined;
    }
    if (Array.isArray(val.deliverableIds)) {
      cleanItem.deliverableIds = val.deliverableIds.filter(
        (id): id is string => typeof id === 'string'
      );
    }
    if (val.reviewState === 'reviewed' || val.reviewState === 'unreviewed') {
      cleanItem.reviewState = val.reviewState;
    }
    if (typeof val.reviewNote === 'string') {
      cleanItem.reviewNote = val.reviewNote;
    }
    if (typeof val.reviewedAt === 'string' || val.reviewedAt === null) {
      cleanItem.reviewedAt = val.reviewedAt;
    }
    cleanOverrides[reqId] = cleanItem;
  }

  return { overrides: cleanOverrides };
}

function hydrateVersionSnapshots(
  raw: unknown,
  fallbackProjectId: string
): { items: BriefVersionSnapshot[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: BriefVersionSnapshot[] = [];
  let dropped = 0;

  for (const entry of raw) {
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      !isFiniteNumber(entry.versionNumber) ||
      typeof entry.label !== 'string' ||
      typeof entry.requestText !== 'string'
    ) {
      dropped += 1;
      continue;
    }

    const { analysis } = hydrateAnalysis(entry.analysis);
    if (!analysis) {
      dropped += 1;
      continue;
    }

    const qRes = hydrateQuestionList(entry.questions);
    const bfRes = hydrateBriefFieldList(entry.briefFields);
    const delRes = hydrateDeliverableList(entry.deliverables);
    const uncRes = hydrateFindingList(entry.unclearFindings);
    const missRes = hydrateFindingList(entry.missingFindings);

    const changedFields: VersionFieldDiff[] = Array.isArray(
      entry.changedFields
    )
      ? entry.changedFields
          .filter(
            (cf): cf is Record<string, unknown> =>
              isPlainObject(cf) &&
              typeof cf.label === 'string' &&
              typeof cf.before === 'string' &&
              typeof cf.after === 'string'
          )
          .map((cf) => ({
            label: cf.label as string,
            before: cf.before as string,
            after: cf.after as string,
          }))
      : [];

    items.push({
      id: entry.id,
      versionNumber: entry.versionNumber,
      label: entry.label,
      createdAt:
        typeof entry.createdAt === 'string'
          ? entry.createdAt
          : new Date().toISOString(),
      summary: typeof entry.summary === 'string' ? entry.summary : entry.label,
      changedFields,
      resolvedCount: isFiniteNumber(entry.resolvedCount)
        ? entry.resolvedCount
        : analysis.completeness.resolved_count,
      totalCount:
        isFiniteNumber(entry.totalCount) && entry.totalCount > 0
          ? entry.totalCount
          : analysis.completeness.total_count,
      projectId:
        typeof entry.projectId === 'string' && entry.projectId
          ? entry.projectId
          : fallbackProjectId,
      requestText: entry.requestText,
      analysis,
      unclearFindings:
        Array.isArray(entry.unclearFindings) ? uncRes.items : analysis.unclear,
      missingFindings:
        Array.isArray(entry.missingFindings) ? missRes.items : analysis.missing,
      questions: Array.isArray(entry.questions)
        ? qRes.items
        : analysis.questions,
      briefFields: Array.isArray(entry.briefFields)
        ? bfRes.items
        : analysis.brief_fields,
      deliverables: Array.isArray(entry.deliverables)
        ? delRes.items
        : analysis.deliverables,
      scopeSession: hydrateScopeSession(entry.scopeSession),
      impactAssessment: hydrateImpactAssessment(entry.impactAssessment),
      traceabilityState: hydrateTraceabilityState(entry.traceabilityState),
    });
  }

  return { items, dropped };
}

export function saveActiveWorkspace(
  snapshot: ActiveWorkspaceSnapshot
): StorageOperationResult {
  try {
    localStorage.setItem(
      ACTIVE_WORKSPACE_STORAGE_KEY,
      JSON.stringify(snapshot)
    );
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      try {
        const trimmed: ActiveWorkspaceSnapshot = {
          ...snapshot,
          versions: snapshot.versions.slice(-3),
        };
        localStorage.setItem(
          ACTIVE_WORKSPACE_STORAGE_KEY,
          JSON.stringify(trimmed)
        );
        return {
          ok: true,
          error:
            'Browser storage was nearly full; trimmed older history snapshots to preserve current workspace.',
        };
      } catch {
        return {
          ok: false,
          error:
            'Browser storage quota exceeded—unsaved edits are still in memory, but autosave failed. Download PDF or clear old browser data.',
        };
      }
    }
    return {
      ok: false,
      error:
        'Could not write to browser localStorage (storage may be blocked).',
    };
  }
}

export function loadActiveWorkspace(): StorageOperationResult<ActiveWorkspaceSnapshot | null> {
  try {
    const raw = localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    if (!raw) return { ok: true, data: null };

    const parsed = JSON.parse(raw) as unknown;
    if (!isPlainObject(parsed)) {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error: 'Stored workspace data was corrupted and could not be restored.',
      };
    }

    const recoverableText =
      typeof parsed.requestText === 'string' && parsed.requestText.trim()
        ? parsed.requestText
        : undefined;

    if (
      parsed.schemaVersion !== 1 ||
      typeof parsed.requestText !== 'string' ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.briefFields) ||
      !Array.isArray(parsed.deliverables)
    ) {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error: 'Stored workspace data was corrupted and could not be restored.',
        ...(recoverableText ? { recoveredRequestText: recoverableText } : {}),
      };
    }

    let hydratedAnalysis: AnalyzeResponse | null = null;
    let droppedCount = 0;

    if (parsed.analysis !== null && parsed.analysis !== undefined) {
      const analysisRes = hydrateAnalysis(parsed.analysis);
      if (!analysisRes.analysis) {
        localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
        return {
          ok: false,
          data: null,
          error:
            'Stored analysis data was corrupted and cleared. Any recoverable request text was preserved.',
          ...(recoverableText ? { recoveredRequestText: recoverableText } : {}),
        };
      }
      hydratedAnalysis = analysisRes.analysis;
      droppedCount += analysisRes.droppedNested;
    }

    const projectId =
      typeof parsed.projectId === 'string' && parsed.projectId
        ? parsed.projectId
        : createProjectId();

    const qRes = hydrateQuestionList(parsed.questions);
    const bfRes = hydrateBriefFieldList(parsed.briefFields);
    const delRes = hydrateDeliverableList(parsed.deliverables);
    const uncRes = Array.isArray(parsed.unclearFindings)
      ? hydrateFindingList(parsed.unclearFindings)
      : { items: hydratedAnalysis?.unclear ?? [], dropped: 0 };
    const missRes = Array.isArray(parsed.missingFindings)
      ? hydrateFindingList(parsed.missingFindings)
      : { items: hydratedAnalysis?.missing ?? [], dropped: 0 };
    const draftsRes = hydrateAnswerDrafts(parsed.answerDrafts);
    const versionsRes = hydrateVersionSnapshots(parsed.versions, projectId);
    const crRes = hydrateChangeRequestVersions(parsed.changeRequestVersions);
    const approvalHistRes = hydrateApprovalHistory(parsed.approvalHistory);

    droppedCount +=
      qRes.dropped +
      bfRes.dropped +
      delRes.dropped +
      uncRes.dropped +
      missRes.dropped +
      draftsRes.dropped +
      versionsRes.dropped +
      crRes.dropped +
      approvalHistRes.dropped;

    const hydrated: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId,
      savedAt:
        typeof parsed.savedAt === 'string'
          ? parsed.savedAt
          : new Date().toISOString(),
      view:
        parsed.view === 'home' || parsed.view === 'workspace'
          ? parsed.view
          : 'home',
      activeTab:
        parsed.activeTab === 'findings' ||
        parsed.activeTab === 'questions' ||
        parsed.activeTab === 'brief' ||
        parsed.activeTab === 'scope' ||
        parsed.activeTab === 'impact' ||
        parsed.activeTab === 'traceability'
          ? parsed.activeTab
          : 'findings',
      requestText: parsed.requestText,
      analysis: hydratedAnalysis,
      unclearFindings: uncRes.items,
      missingFindings: missRes.items,
      questions: qRes.items,
      answerDrafts: draftsRes.drafts,
      briefFields: bfRes.items,
      deliverables: delRes.items,
      versions: versionsRes.items,
      hasUnsavedChanges: Boolean(parsed.hasUnsavedChanges),
      scopeSession: hydrateScopeSession(parsed.scopeSession),
      impactAssessment: hydrateImpactAssessment(parsed.impactAssessment),
      approvalState: hydrateApprovalState(parsed.approvalState),
      changeRequestVersions: crRes.items,
      approvalHistory: approvalHistRes.items,
      traceabilityState: hydrateTraceabilityState(parsed.traceabilityState),
    };

    return {
      ok: true,
      data: hydrated,
      ...(droppedCount > 0
        ? {
            error: `${droppedCount} corrupted local storage entry/entries were skipped while preserving recoverable workspace data.`,
          }
        : {}),
    };
  } catch {
    try {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    } catch {
      // ignore
    }
    return {
      ok: false,
      data: null,
      error: 'Stored workspace JSON was corrupted and was safely cleared.',
    };
  }
}

export function clearActiveWorkspace(): void {
  try {
    localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function saveNamedDraft(draft: SavedDraft): StorageOperationResult {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      return {
        ok: false,
        error:
          'Browser storage quota exceeded—could not save draft. Export your PDF before closing.',
      };
    }
    return {
      ok: false,
      error: 'Could not save draft to browser storage.',
    };
  }
}

export function loadNamedDraft(): StorageOperationResult<SavedDraft | null> {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { ok: true, data: null };

    const parsed = JSON.parse(raw) as unknown;
    if (!isPlainObject(parsed) || typeof parsed.requestText !== 'string') {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error: 'Saved browser draft was corrupted and was safely cleared.',
      };
    }

    const recoverableText = parsed.requestText.trim()
      ? parsed.requestText
      : undefined;

    const analysisRes = hydrateAnalysis(parsed.analysis);
    if (!analysisRes.analysis) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error:
          'Saved browser draft analysis was corrupted and cleared. Any recoverable request text was preserved.',
        ...(recoverableText ? { recoveredRequestText: recoverableText } : {}),
      };
    }

    const hydratedAnalysis = analysisRes.analysis;
    const projectId =
      typeof parsed.projectId === 'string' && parsed.projectId
        ? parsed.projectId
        : createProjectId();

    const qRes = Array.isArray(parsed.questions)
      ? hydrateQuestionList(parsed.questions)
      : { items: hydratedAnalysis.questions, dropped: 0 };
    const bfRes = Array.isArray(parsed.briefFields)
      ? hydrateBriefFieldList(parsed.briefFields)
      : { items: hydratedAnalysis.brief_fields, dropped: 0 };
    const delRes = Array.isArray(parsed.deliverables)
      ? hydrateDeliverableList(parsed.deliverables)
      : { items: hydratedAnalysis.deliverables, dropped: 0 };
    const versionsRes = hydrateVersionSnapshots(parsed.versions, projectId);
    const crRes = hydrateChangeRequestVersions(parsed.changeRequestVersions);
    const approvalHistRes = hydrateApprovalHistory(parsed.approvalHistory);

    const droppedCount =
      analysisRes.droppedNested +
      qRes.dropped +
      bfRes.dropped +
      delRes.dropped +
      versionsRes.dropped +
      crRes.dropped +
      approvalHistRes.dropped;

    const hydrated: SavedDraft = {
      projectId,
      savedAt:
        typeof parsed.savedAt === 'string'
          ? parsed.savedAt
          : new Date().toISOString(),
      step:
        parsed.step === 'paste' ||
        parsed.step === 'review' ||
        parsed.step === 'copy'
          ? parsed.step
          : 'review',
      reviewTab:
        parsed.reviewTab === 'findings' ||
        parsed.reviewTab === 'questions' ||
        parsed.reviewTab === 'brief' ||
        parsed.reviewTab === 'scope' ||
        parsed.reviewTab === 'impact' ||
        parsed.reviewTab === 'traceability'
          ? parsed.reviewTab
          : 'findings',
      requestText: parsed.requestText,
      analysis: hydratedAnalysis,
      questions: qRes.items,
      briefFields: bfRes.items,
      deliverables: delRes.items,
      versions: versionsRes.items,
      scopeSession: hydrateScopeSession(parsed.scopeSession),
      impactAssessment: hydrateImpactAssessment(parsed.impactAssessment),
      approvalState: hydrateApprovalState(parsed.approvalState),
      changeRequestVersions: crRes.items,
      approvalHistory: approvalHistRes.items,
      traceabilityState: hydrateTraceabilityState(parsed.traceabilityState),
    };

    return {
      ok: true,
      data: hydrated,
      ...(droppedCount > 0
        ? {
            error: `${droppedCount} corrupted saved-draft entry/entries were skipped while preserving recoverable draft data.`,
          }
        : {}),
    };
  } catch {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    return {
      ok: false,
      data: null,
      error: 'Saved browser draft JSON was corrupted and was safely cleared.',
    };
  }
}

export function discardNamedDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}