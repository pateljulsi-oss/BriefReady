import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  SavedDraft,
} from '../types/analysis';
import { createEmptyScopeSession } from './scopeChanges';
import {
  appendChangeRequestRevision,
  buildChangeRequestDocument,
  createEmptyImpactAssessment,
  createInitialApprovalState,
} from './scopeImpact';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  DRAFT_STORAGE_KEY,
  computeVersionDiff,
  loadActiveWorkspace,
  loadNamedDraft,
  recordMeaningfulVersion,
  saveActiveWorkspace,
  saveNamedDraft,
  type BriefVersionSnapshot,
} from './versionHistory';

function makeBaseCandidate(projectId = 'proj_alpha') {
  const briefFields: BriefField[] = [
    {
      key: 'project_overview',
      label: 'Project overview',
      value: 'Website for consulting business',
      is_confirmed: true,
      source_finding_ids: ['C1'],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'pages',
      label: 'Pages or screens',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q1'],
      client_hint: null,
      edited_by_user: false,
    },
  ];
  const deliverables: DeliverableItem[] = [
    {
      id: 'D1',
      text: 'Website for consulting business',
      finding_id: 'C1',
      quote: 'website for consulting business',
      is_confirmed: true,
      completed: false,
    },
  ];
  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Which pages?',
      reason: 'Scope',
      finding_ids: ['M1'],
      category: 'pages',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
  ];
  const analysis: AnalyzeResponse = {
    original_request: 'Need a website for consulting business',
    normalized_request: 'Need a website for consulting business',
    is_demo: true,
    mode_label: 'Demo',
    warnings: [],
    confirmed: [
      {
        id: 'C1',
        status: 'confirmed',
        title: 'Consulting website',
        description: 'Website for consulting business.',
        category: 'project_type',
        category_label: 'Project type',
        priority: 'medium',
        evidence: {
          quote: 'website for consulting business',
          start: 7,
          end: 36,
          verified: true,
          claim_supported: true,
        },
        reason: null,
        related_question_id: null,
        related_question_text: null,
        downgraded: false,
      },
    ],
    unclear: [],
    missing: [
      {
        id: 'M1',
        status: 'missing',
        title: 'Pages or screens',
        description: 'No page list stated.',
        category: 'pages',
        category_label: 'Pages',
        priority: 'high',
        evidence: null,
        reason: null,
        related_question_id: 'Q1',
        related_question_text: 'Which pages?',
        downgraded: false,
      },
    ],
    vague_terms: [],
    questions,
    brief_fields: briefFields,
    deliverables,
    completeness: {
      resolved_count: 1,
      total_count: 9,
      explanation: 'Test',
      categories: [],
    },
    evidence_stats: { total_quotes: 1, verified_quotes: 1, downgraded_count: 0 },
  };

  return {
    projectId,
    summary: 'Initial verified analysis',
    resolvedCount: 1,
    totalCount: 9,
    requestText: analysis.original_request,
    analysis,
    unclearFindings: analysis.unclear,
    missingFindings: analysis.missing,
    questions,
    briefFields,
    deliverables,
  };
}

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  forceQuotaError = false;

  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    if (this.forceQuotaError) {
      const err = new DOMException('Quota exceeded', 'QuotaExceededError');
      throw err;
    }
    this.store.set(key, value);
  }
}

describe('Meaningful brief version history & browser persistence', () => {
  let memStorage: MemoryStorage;
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    memStorage = new MemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: memStorage,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('records initial v1 snapshot and skips duplicate snapshots when nothing changed', () => {
    const base = makeBaseCandidate();
    expect(
      computeVersionDiff(
        null,
        base.briefFields,
        base.deliverables,
        base.questions
      )
    ).toEqual([]);

    const r1 = recordMeaningfulVersion([], base);
    expect(r1.created).toBe(true);
    expect(r1.versions).toHaveLength(1);
    expect(r1.versions[0].label).toBe('v1');

    const r2 = recordMeaningfulVersion(r1.versions, {
      ...base,
      summary: 'Tab click or identical save',
    });
    expect(r2.created).toBe(false);
    expect(r2.versions).toHaveLength(1);
  });

  it('records v2 with accurate field diffs and isolates versions by projectId', () => {
    const baseA = makeBaseCandidate('proj_alpha');
    const r1 = recordMeaningfulVersion([], baseA);

    const updatedBrief = baseA.briefFields.map((f) =>
      f.key === 'pages'
        ? {
            ...f,
            value: 'Home, Services, Contact',
            is_confirmed: true,
            answered_by_question_id: 'Q1',
          }
        : f
    );
    const updatedQuestions = baseA.questions.map((q) =>
      q.id === 'Q1'
        ? {
            ...q,
            answer: 'Home, Services, Contact',
            resolved: true,
            clarification_status: 'decision_confirmed' as const,
          }
        : q
    );

    const r2 = recordMeaningfulVersion(r1.versions, {
      ...baseA,
      summary: 'Confirmed Q1 (Pages)',
      resolvedCount: 2,
      briefFields: updatedBrief,
      questions: updatedQuestions,
    });

    expect(r2.created).toBe(true);
    expect(r2.versions).toHaveLength(2);
    expect(r2.versions[1].label).toBe('v2');
    expect(r2.versions[1].changedFields).toEqual(
      expect.arrayContaining([
        {
          label: 'Pages or screens',
          before: 'To be confirmed',
          after: 'Home, Services, Contact',
        },
        {
          label: 'Confirmed question answers',
          before: 'None',
          after: 'Q1: Home, Services, Contact',
        },
      ])
    );

    // Project B must start fresh at v1 without inheriting Project A's v1/v2
    const baseB = makeBaseCandidate('proj_beta');
    const rB = recordMeaningfulVersion(r2.versions, baseB);
    expect(rB.versions).toHaveLength(1);
    expect(rB.versions[0].projectId).toBe('proj_beta');
    expect(rB.versions[0].label).toBe('v1');

    const v1: BriefVersionSnapshot = r2.versions[0];
    const diffCheck = computeVersionDiff(
      v1,
      updatedBrief,
      baseA.deliverables,
      updatedQuestions
    );
    expect(diffCheck.length).toBeGreaterThanOrEqual(2);
  });

  it('restores an older snapshot non-destructively while keeping prior versions intact', () => {
    const base = makeBaseCandidate('proj_restore');
    const r1 = recordMeaningfulVersion([], base);

    const editedBrief = base.briefFields.map((f) =>
      f.key === 'pages'
        ? { ...f, value: 'Home, Pricing', is_confirmed: true, edited_by_user: true }
        : f
    );
    const r2 = recordMeaningfulVersion(r1.versions, {
      ...base,
      summary: 'Manual brief edit',
      briefFields: editedBrief,
    });
    expect(r2.versions).toHaveLength(2);

    // Restore v1 after v2: creates v3 without deleting v1 or v2
    const snapV1 = r2.versions[0];
    const r3 = recordMeaningfulVersion(r2.versions, {
      projectId: snapV1.projectId,
      summary: `Restored ${snapV1.label}`,
      resolvedCount: snapV1.resolvedCount,
      totalCount: snapV1.totalCount,
      requestText: snapV1.requestText,
      analysis: snapV1.analysis,
      unclearFindings: snapV1.unclearFindings,
      missingFindings: snapV1.missingFindings,
      questions: snapV1.questions,
      briefFields: snapV1.briefFields,
      deliverables: snapV1.deliverables,
    });

    expect(r3.created).toBe(true);
    expect(r3.versions).toHaveLength(3);
    expect(r3.versions[2].label).toBe('v3');
    expect(r3.versions[2].summary).toBe('Restored v1');
    expect(r3.versions[2].changedFields).toEqual([
      {
        label: 'Pages or screens',
        before: 'Home, Pricing',
        after: 'To be confirmed',
      },
    ]);
  });

  it('preserves version history inside saved drafts and restores active workspace across refresh', () => {
    const base = makeBaseCandidate('proj_saved');
    const { versions } = recordMeaningfulVersion([], base);

    const draft: SavedDraft = {
      projectId: 'proj_saved',
      savedAt: new Date().toISOString(),
      step: 'copy',
      reviewTab: 'brief',
      requestText: base.requestText,
      analysis: base.analysis,
      questions: base.questions,
      briefFields: base.briefFields,
      deliverables: base.deliverables,
      versions,
    };

    const saveRes = saveNamedDraft(draft);
    expect(saveRes.ok).toBe(true);

    const loadedDraft = loadNamedDraft();
    expect(loadedDraft.ok).toBe(true);
    expect(loadedDraft.data?.projectId).toBe('proj_saved');
    expect(loadedDraft.data?.versions).toHaveLength(1);
    expect(loadedDraft.data?.versions[0].label).toBe('v1');

    const activeSnap: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId: 'proj_saved',
      savedAt: new Date().toISOString(),
      view: 'workspace',
      activeTab: 'brief',
      requestText: base.requestText,
      analysis: base.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: base.questions,
      answerDrafts: { Q1: 'Home, About' },
      briefFields: base.briefFields,
      deliverables: base.deliverables,
      versions,
      hasUnsavedChanges: true,
    };
    expect(saveActiveWorkspace(activeSnap).ok).toBe(true);

    const restored = loadActiveWorkspace();
    expect(restored.ok).toBe(true);
    expect(restored.data?.answerDrafts.Q1).toBe('Home, About');
    expect(restored.data?.versions).toHaveLength(1);
  });

  it('hydrates incomplete optional arrays safely and rejects invalid analysis shapes while preserving recoverable requestText', () => {
    const base = makeBaseCandidate('proj_partial');
    // Older/incomplete localStorage object missing optional arrays & malformed answerDrafts
    memStorage.setItem(
      ACTIVE_WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        requestText: base.requestText,
        analysis: base.analysis,
        questions: base.questions,
        briefFields: base.briefFields,
        deliverables: base.deliverables,
        answerDrafts: ['invalid-array-not-object'],
      })
    );

    const hydrated = loadActiveWorkspace();
    expect(hydrated.ok).toBe(true);
    expect(hydrated.data?.unclearFindings).toEqual([]);
    expect(hydrated.data?.missingFindings).toHaveLength(1);
    expect(hydrated.data?.missingFindings[0].id).toBe('M1');
    expect(hydrated.data?.versions).toEqual([]);
    expect(hydrated.data?.answerDrafts).toEqual({});

    // Malformed nested `analysis` shape must be rejected & cleared safely, while returning recoverable requestText
    memStorage.setItem(
      ACTIVE_WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        requestText: base.requestText,
        analysis: { original_request: 'x', confirmed: 'not-an-array' },
        questions: [],
        briefFields: [],
        deliverables: [],
      })
    );
    const badAnalysis = loadActiveWorkspace();
    expect(badAnalysis.ok).toBe(false);
    expect(badAnalysis.data).toBeNull();
    expect(badAnalysis.recoveredRequestText).toBe(base.requestText);
    expect(memStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeNull();

    // Non-array completeness.categories or invalid evidence_stats must also be rejected
    memStorage.setItem(
      ACTIVE_WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        requestText: base.requestText,
        analysis: {
          ...base.analysis,
          completeness: {
            resolved_count: 1,
            total_count: 9,
            explanation: 'Bad',
            categories: 'not-an-array',
          },
        },
        questions: [],
        briefFields: [],
        deliverables: [],
      })
    );
    const badCategories = loadActiveWorkspace();
    expect(badCategories.ok).toBe(false);
    expect(badCategories.data).toBeNull();
    expect(badCategories.recoveredRequestText).toBe(base.requestText);
  });

  it('filters corrupted individual nested records and non-string answerDrafts without deleting valid workspace data', () => {
    const base = makeBaseCandidate('proj_filter');
    const { versions } = recordMeaningfulVersion([], base);

    const crDoc = buildChangeRequestDocument({
      analysis: base.analysis,
      questions: base.questions,
      deliverables: base.deliverables,
      scopeSession: createEmptyScopeSession(),
      assessment: createEmptyImpactAssessment('Consulting Site'),
      approvalState: createInitialApprovalState(),
    });
    const { revisions: validCrRevs } = appendChangeRequestRevision({
      existing: [],
      document: crDoc,
      assessment: createEmptyImpactAssessment('Consulting Site'),
    });

    const validApprovalEvent: ApprovalHistoryEntry = {
      id: 'APR-1',
      timestamp: '2026-12-14T10:00:00.000Z',
      fromStatus: 'draft',
      toStatus: 'awaiting_client_approval',
      changeRequestVersionId: 'CR-v1',
      changeRequestVersionLabel: 'CR-v1',
      approvalDate: null,
      notes: 'Sent to client',
      recordedBy: 'freelancer_manual',
    };

    memStorage.setItem(
      ACTIVE_WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        projectId: 'proj_filter',
        savedAt: '2026-12-14T10:00:00.000Z',
        view: 'workspace',
        activeTab: 'questions',
        requestText: base.requestText,
        analysis: {
          ...base.analysis,
          confirmed: [
            ...base.analysis.confirmed,
            { id: '', title: 'Missing ID' },
            null,
          ],
          unclear: [
            {
              id: 'U1',
              status: 'unclear',
              title: 'Visual style',
              category: 'design_direction',
              evidence: { quote: 'bad', start: 10, end: 2, verified: true },
            },
            'corrupted-string-entry',
          ],
        },
        questions: [
          ...base.questions,
          { id: 'Q-bad', question: 'Missing category' },
          null,
        ],
        answerDrafts: {
          Q1: 'Home, About, Contact',
          Q2: 42,
          Q3: null,
          Q4: { nested: true },
        },
        briefFields: [
          ...base.briefFields,
          { key: '', label: 'Broken key' },
        ],
        deliverables: [
          ...base.deliverables,
          { id: 'D-bad' },
        ],
        versions: [
          ...versions,
          { id: 'v-corrupt', versionNumber: 'NaN', label: 'v2', analysis: null },
        ],
        changeRequestVersions: [
          ...validCrRevs,
          { id: 'CR-broken', versionNumber: 2, label: 'CR-v2', document: {} },
        ],
        approvalHistory: [
          validApprovalEvent,
          { id: 'APR-bad', fromStatus: 'invented', toStatus: 'approved' },
        ],
      })
    );

    const loaded = loadActiveWorkspace();
    expect(loaded.ok).toBe(true);
    expect(loaded.data).not.toBeNull();
    expect(loaded.error).toContain('skipped');

    // Valid records preserved; corrupted entries filtered out
    expect(loaded.data?.analysis?.confirmed).toHaveLength(1);
    expect(loaded.data?.analysis?.unclear).toHaveLength(1);
    // Reversed evidence span (start 10 > end 2) safely nulled instead of crashing
    expect(loaded.data?.analysis?.unclear[0].evidence).toBeNull();
    expect(loaded.data?.questions).toHaveLength(1);
    expect(loaded.data?.briefFields).toHaveLength(2);
    expect(loaded.data?.deliverables).toHaveLength(1);
    expect(loaded.data?.versions).toHaveLength(1);
    expect(loaded.data?.changeRequestVersions).toHaveLength(1);
    expect(loaded.data?.approvalHistory).toHaveLength(1);
    // Only string answerDrafts restored
    expect(loaded.data?.answerDrafts).toEqual({ Q1: 'Home, About, Contact' });
  });

  it('safely hydrates older saved drafts missing newer schema fields', () => {
    const base = makeBaseCandidate('proj_legacy_draft');
    // Minimal older draft missing normalized_request, warnings, vague_terms, questions/briefFields/deliverables on top-level,
    // and missing newer optional fields on nested records
    memStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        requestText: base.requestText,
        analysis: {
          original_request: base.requestText,
          confirmed: [
            {
              id: 'C1',
              status: 'confirmed',
              title: 'Consulting website',
              category: 'project_type',
              evidence: {
                quote: 'website for consulting business',
                start: 7,
                end: 36,
                verified: true,
              },
            },
          ],
          unclear: [],
          missing: [],
          questions: [
            {
              id: 'Q1',
              question: 'Which pages?',
              category: 'pages',
              answer: 'Home, Services',
              resolved: true,
            },
          ],
          brief_fields: [
            {
              key: 'pages',
              label: 'Pages or screens',
              value: 'Home, Services',
              is_confirmed: true,
            },
          ],
          deliverables: [
            {
              id: 'D1',
              text: 'Consulting website',
            },
          ],
          completeness: {
            resolved_count: 1,
            total_count: 9,
          },
          evidence_stats: {
            total_quotes: 1,
            verified_quotes: 1,
          },
        },
      })
    );

    const loaded = loadNamedDraft();
    expect(loaded.ok).toBe(true);
    expect(loaded.data).not.toBeNull();
    expect(loaded.data?.step).toBe('review');
    expect(loaded.data?.reviewTab).toBe('findings');
    expect(loaded.data?.analysis.warnings).toEqual([]);
    expect(loaded.data?.analysis.vague_terms).toEqual([]);
    expect(loaded.data?.analysis.completeness.categories).toEqual([]);
    expect(loaded.data?.questions).toHaveLength(1);
    expect(loaded.data?.questions[0].clarification_status).toBe(
      'decision_confirmed'
    );
    expect(loaded.data?.questions[0].finding_ids).toEqual([]);
    expect(loaded.data?.briefFields[0].source_finding_ids).toEqual([]);
    expect(loaded.data?.deliverables[0].is_confirmed).toBe(true);
    expect(loaded.data?.deliverables[0].completed).toBe(false);
    expect(loaded.data?.traceabilityState).toEqual({ overrides: {} });
  });

  it('handles corrupted localStorage JSON and QuotaExceededError without crashing', () => {
    memStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, '{not-valid-json');
    const corruptedActive = loadActiveWorkspace();
    expect(corruptedActive.ok).toBe(false);
    expect(corruptedActive.data).toBeNull();
    expect(memStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeNull();

    memStorage.setItem(DRAFT_STORAGE_KEY, '{"bad": true}');
    const corruptedDraft = loadNamedDraft();
    expect(corruptedDraft.ok).toBe(false);
    expect(corruptedDraft.data).toBeNull();

    memStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        requestText: 'Keep my typed request text',
        analysis: { original_request: 'x', confirmed: 'corrupted' },
      })
    );
    const recoveredDraft = loadNamedDraft();
    expect(recoveredDraft.ok).toBe(false);
    expect(recoveredDraft.data).toBeNull();
    expect(recoveredDraft.recoveredRequestText).toBe(
      'Keep my typed request text'
    );

    const base = makeBaseCandidate('proj_quota');
    memStorage.forceQuotaError = true;
    const quotaDraftRes = saveNamedDraft({
      projectId: 'proj_quota',
      savedAt: new Date().toISOString(),
      step: 'review',
      reviewTab: 'findings',
      requestText: base.requestText,
      analysis: base.analysis,
      questions: base.questions,
      briefFields: base.briefFields,
      deliverables: base.deliverables,
      versions: [],
    });
    expect(quotaDraftRes.ok).toBe(false);
    expect(quotaDraftRes.error?.toLowerCase()).toContain('quota');
  });
});