import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  BriefField,
  BriefVersionSnapshot,
  ClarificationQuestion,
  DeliverableItem,
  Finding,
  SavedDraft,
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
}

export function createProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `proj_${Date.now()}_${rand}`;
}

function buildStateFingerprint(input: {
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  questions: ClarificationQuestion[];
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
  return JSON.stringify({ briefSig, delivSig, qSig });
}

export function computeVersionDiff(
  previous: BriefVersionSnapshot | null,
  nextBriefFields: BriefField[],
  nextDeliverables: DeliverableItem[],
  nextQuestions: ClarificationQuestion[]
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

  return diffs;
}

export function recordMeaningfulVersion(
  existing: BriefVersionSnapshot[],
  candidate: VersionCandidateInput
): { versions: BriefVersionSnapshot[]; created: boolean } {
  // Isolate strictly to snapshots belonging to the same projectId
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
          candidate.questions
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

export function saveActiveWorkspace(
  snapshot: ActiveWorkspaceSnapshot
): StorageOperationResult {
  try {
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      // Retry once after trimming older version snapshots beyond the latest 3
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
      projectId: typeof parsed.projectId === 'string' && parsed.projectId ? parsed.projectId : createProjectId(),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      view: parsed.view === 'home' || parsed.view === 'workspace' ? parsed.view : 'home',
      activeTab:
        parsed.activeTab === 'findings' ||
        parsed.activeTab === 'questions' ||
        parsed.activeTab === 'brief'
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
        parsed.reviewTab === 'brief'
          ? parsed.reviewTab
          : 'findings',
      requestText: parsed.requestText,
      analysis: parsed.analysis,
      questions: parsed.questions,
      briefFields: parsed.briefFields,
      deliverables: parsed.deliverables,
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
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