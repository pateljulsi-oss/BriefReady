import type {
  AcceptedScopeChangeRecord,
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  ApprovalState,
  BriefField,
  BriefVersionSnapshot,
  ChangeRequestRevision,
  ClarificationQuestion,
  DeliverableItem,
  Finding,
  SavedDraft,
  ScopeChangeSessionState,
  ScopeImpactAssessment,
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

export function createProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `proj_${Date.now()}_${rand}`;
}

function buildStateFingerprint(input: {
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  questions: ClarificationQuestion[];
  impactAssessment?: ScopeImpactAssessment | null;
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
  return JSON.stringify({ briefSig, delivSig, qSig, impactSig });
}

export function computeVersionDiff(
  previous: BriefVersionSnapshot | null,
  nextBriefFields: BriefField[],
  nextDeliverables: DeliverableItem[],
  nextQuestions: ClarificationQuestion[],
  nextImpactAssessment?: ScopeImpactAssessment | null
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
    const impactFields: { key: keyof NonNullable<typeof nextImpact>; label: string }[] = [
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
          candidate.impactAssessment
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
    unclearFindings: JSON.parse(JSON.stringify(candidate.unclearFindings)) as Finding[],
    missingFindings: JSON.parse(JSON.stringify(candidate.missingFindings)) as Finding[],
    questions: JSON.parse(JSON.stringify(candidate.questions)) as ClarificationQuestion[],
    briefFields: JSON.parse(JSON.stringify(candidate.briefFields)) as BriefField[],
    deliverables: JSON.parse(JSON.stringify(candidate.deliverables)) as DeliverableItem[],
    scopeSession: candidate.scopeSession
      ? (JSON.parse(JSON.stringify(candidate.scopeSession)) as ScopeChangeSessionState)
      : null,
    impactAssessment: candidate.impactAssessment
      ? (JSON.parse(
          JSON.stringify(candidate.impactAssessment)
        ) as ScopeImpactAssessment)
      : null,
  };

  const nextList = [...sameProjectVersions, snapshot].slice(-MAX_STORED_VERSIONS);
  return { versions: nextList, created: true };
}

function isQuotaError(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  );
}

function isValidAnalysisShape(value: unknown): value is AnalyzeResponse {
  if (!value || typeof value !== 'object') return false;
  const a = value as Partial<AnalyzeResponse>;
  return (
    typeof a.original_request === 'string' &&
    Array.isArray(a.confirmed) &&
    Array.isArray(a.unclear) &&
    Array.isArray(a.missing) &&
    Boolean(a.completeness && typeof a.completeness === 'object') &&
    Boolean(a.evidence_stats && typeof a.evidence_stats === 'object')
  );
}

function hydrateAcceptedChanges(raw: unknown): AcceptedScopeChangeRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is AcceptedScopeChangeRecord =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof item.recordId === 'string' &&
          typeof item.sourceMessage === 'string' &&
          item.reviewStatus === 'accepted' &&
          item.change &&
          typeof item.change === 'object'
      )
  );
}

function hydrateScopeSession(raw: unknown): ScopeChangeSessionState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const s = raw as Partial<ScopeChangeSessionState>;
  return {
    newMessage: typeof s.newMessage === 'string' ? s.newMessage : '',
    result:
      s.result && typeof s.result === 'object' && Array.isArray(s.result.changes)
        ? s.result
        : null,
    reviewDecisions:
      s.reviewDecisions &&
      typeof s.reviewDecisions === 'object' &&
      !Array.isArray(s.reviewDecisions)
        ? s.reviewDecisions
        : {},
    supersededBaselineIds: Array.isArray(s.supersededBaselineIds)
      ? s.supersededBaselineIds.filter((x): x is string => typeof x === 'string')
      : [],
    acceptedChanges: hydrateAcceptedChanges(s.acceptedChanges),
    lastComparedAt: typeof s.lastComparedAt === 'string' ? s.lastComparedAt : null,
  };
}

function hydrateImpactAssessment(raw: unknown): ScopeImpactAssessment | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const a = raw as Partial<ScopeImpactAssessment>;
  return {
    projectName: typeof a.projectName === 'string' ? a.projectName : '',
    currency: typeof a.currency === 'string' ? a.currency : '',
    originalBudgetInput:
      typeof a.originalBudgetInput === 'string' ? a.originalBudgetInput : '',
    additionalCostInput:
      typeof a.additionalCostInput === 'string' ? a.additionalCostInput : '',
    effortUnit: a.effortUnit === 'hours' ? 'hours' : 'working_days',
    originalEffortInput:
      typeof a.originalEffortInput === 'string' ? a.originalEffortInput : '',
    additionalEffortInput:
      typeof a.additionalEffortInput === 'string' ? a.additionalEffortInput : '',
    originalDeadlineInput:
      typeof a.originalDeadlineInput === 'string' ? a.originalDeadlineInput : '',
    revisedDeadlineInput:
      typeof a.revisedDeadlineInput === 'string' ? a.revisedDeadlineInput : '',
    resourcesOrDependencies:
      typeof a.resourcesOrDependencies === 'string' ? a.resourcesOrDependencies : '',
    notesAndAssumptions:
      typeof a.notesAndAssumptions === 'string' ? a.notesAndAssumptions : '',
    updatedAt: typeof a.updatedAt === 'string' ? a.updatedAt : null,
  };
}

function hydrateApprovalState(raw: unknown): ApprovalState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const st = raw as Partial<ApprovalState>;
  const validStatuses = new Set([
    'draft',
    'awaiting_client_approval',
    'approved',
    'rejected',
    'revision_requested',
  ]);
  return {
    status:
      typeof st.status === 'string' && validStatuses.has(st.status)
        ? st.status
        : 'draft',
    approvalDate: typeof st.approvalDate === 'string' ? st.approvalDate : '',
    approvalNotes: typeof st.approvalNotes === 'string' ? st.approvalNotes : '',
    lastUpdatedAt: typeof st.lastUpdatedAt === 'string' ? st.lastUpdatedAt : null,
  };
}

function hydrateApprovalHistory(raw: unknown): ApprovalHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ApprovalHistoryEntry =>
      Boolean(item && typeof item === 'object' && typeof item.id === 'string')
  );
}

function hydrateChangeRequestVersions(raw: unknown): ChangeRequestRevision[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ChangeRequestRevision =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          item.document &&
          typeof item.document === 'object'
      )
  );
}

export function saveActiveWorkspace(
  snapshot: ActiveWorkspaceSnapshot
): StorageOperationResult {
  try {
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      try {
        const trimmed: ActiveWorkspaceSnapshot = {
          ...snapshot,
          versions: snapshot.versions.slice(-3),
        };
        localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, JSON.stringify(trimmed));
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
      error: 'Could not write to browser localStorage (storage may be blocked).',
    };
  }
}

export function loadActiveWorkspace(): StorageOperationResult<ActiveWorkspaceSnapshot | null> {
  try {
    const raw = localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    if (!raw) return { ok: true, data: null };
    const parsed = JSON.parse(raw) as Partial<ActiveWorkspaceSnapshot>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.schemaVersion !== 1 ||
      typeof parsed.requestText !== 'string' ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.briefFields) ||
      !Array.isArray(parsed.deliverables) ||
      (parsed.analysis !== null &&
        parsed.analysis !== undefined &&
        !isValidAnalysisShape(parsed.analysis))
    ) {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error: 'Stored workspace data was corrupted and could not be restored.',
      };
    }

    const hydrated: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId:
        typeof parsed.projectId === 'string' && parsed.projectId
          ? parsed.projectId
          : createProjectId(),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      view: parsed.view === 'home' || parsed.view === 'workspace' ? parsed.view : 'home',
      activeTab:
        parsed.activeTab === 'findings' ||
        parsed.activeTab === 'questions' ||
        parsed.activeTab === 'brief' ||
        parsed.activeTab === 'scope' ||
        parsed.activeTab === 'impact'
          ? parsed.activeTab
          : 'findings',
      requestText: parsed.requestText,
      analysis: parsed.analysis ?? null,
      unclearFindings: Array.isArray(parsed.unclearFindings)
        ? parsed.unclearFindings
        : parsed.analysis?.unclear ?? [],
      missingFindings: Array.isArray(parsed.missingFindings)
        ? parsed.missingFindings
        : parsed.analysis?.missing ?? [],
      questions: parsed.questions,
      answerDrafts:
        parsed.answerDrafts &&
        typeof parsed.answerDrafts === 'object' &&
        !Array.isArray(parsed.answerDrafts)
          ? parsed.answerDrafts
          : {},
      briefFields: parsed.briefFields,
      deliverables: parsed.deliverables,
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      hasUnsavedChanges: Boolean(parsed.hasUnsavedChanges),
      scopeSession: hydrateScopeSession(parsed.scopeSession),
      impactAssessment: hydrateImpactAssessment(parsed.impactAssessment),
      approvalState: hydrateApprovalState(parsed.approvalState),
      changeRequestVersions: hydrateChangeRequestVersions(parsed.changeRequestVersions),
      approvalHistory: hydrateApprovalHistory(parsed.approvalHistory),
    };
    return { ok: true, data: hydrated };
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
    const parsed = JSON.parse(raw) as Partial<SavedDraft>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.requestText !== 'string' ||
      !isValidAnalysisShape(parsed.analysis) ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.briefFields) ||
      !Array.isArray(parsed.deliverables)
    ) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return {
        ok: false,
        data: null,
        error: 'Saved browser draft was corrupted and was safely cleared.',
      };
    }

    const hydrated: SavedDraft = {
      projectId: parsed.projectId || createProjectId(),
      savedAt: parsed.savedAt || new Date().toISOString(),
      step: parsed.step || 'review',
      reviewTab:
        parsed.reviewTab === 'findings' ||
        parsed.reviewTab === 'questions' ||
        parsed.reviewTab === 'brief' ||
        parsed.reviewTab === 'scope' ||
        parsed.reviewTab === 'impact'
          ? parsed.reviewTab
          : 'findings',
      requestText: parsed.requestText,
      analysis: parsed.analysis,
      questions: parsed.questions,
      briefFields: parsed.briefFields,
      deliverables: parsed.deliverables,
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      scopeSession: hydrateScopeSession(parsed.scopeSession),
      impactAssessment: hydrateImpactAssessment(parsed.impactAssessment),
      approvalState: hydrateApprovalState(parsed.approvalState),
      changeRequestVersions: hydrateChangeRequestVersions(parsed.changeRequestVersions),
      approvalHistory: hydrateApprovalHistory(parsed.approvalHistory),
    };
    return { ok: true, data: hydrated };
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