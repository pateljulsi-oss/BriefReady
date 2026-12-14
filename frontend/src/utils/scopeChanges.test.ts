import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScopeChangesPanel from '../components/ScopeChangesPanel';
import WorkspaceHeader from '../components/WorkspaceHeader';
import { ApiError, compareScopeChanges } from '../services/api';
import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  DetectedScopeChange,
  ScopeChangeSessionState,
  ScopeCompareResponsePayload,
} from '../types/analysis';
import {
  appendAcceptedScopeChangeRecord,
  applyAcceptedScopeChange,
  buildScopeBaseline,
  createEmptyScopeSession,
  MAX_SCOPE_MESSAGE_CHARS,
  validateScopeMessage,
} from './scopeChanges';
import {
  buildChangeRequestDocument,
  buildOriginalBaselineScopeSnapshot,
  createEmptyImpactAssessment,
  createInitialApprovalState,
  getAcceptedScopeChangeRecords,
  getAcceptedScopeChanges,
  getUnresolvedClarificationItems,
} from './scopeImpact';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  loadActiveWorkspace,
  recordMeaningfulVersion,
  saveActiveWorkspace,
} from './versionHistory';

function makeFixture() {
  const analysis: AnalyzeResponse = {
    original_request:
      'Build a consulting website with Homepage, Contact page, booking online, no online payments, launch May 10, 2027, budget max $2,500.',
    normalized_request:
      'Build a consulting website with Homepage, Contact page, booking online, no online payments, launch May 10, 2027, budget max $2,500.',
    is_demo: false,
    mode_label: 'Live Gemini AI',
    warnings: [],
    confirmed: [
      {
        id: 'C1',
        status: 'confirmed',
        title: 'Homepage',
        description: 'Includes Homepage.',
        category: 'pages',
        category_label: 'Pages',
        priority: 'high',
        evidence: { quote: 'Homepage', start: 32, end: 40, verified: true },
        reason: null,
        related_question_id: null,
        related_question_text: null,
        downgraded: false,
      },
      {
        id: 'C2',
        status: 'confirmed',
        title: 'No online payments',
        description: 'Excluded online payments.',
        category: 'constraints',
        category_label: 'Constraints',
        priority: 'high',
        evidence: { quote: 'no online payments', start: 72, end: 90, verified: true },
        reason: null,
        related_question_id: null,
        related_question_text: null,
        downgraded: false,
      },
      {
        id: 'C3',
        status: 'confirmed',
        title: 'Launch May 10, 2027',
        description: 'Target launch May 10, 2027.',
        category: 'deadline',
        category_label: 'Deadline',
        priority: 'high',
        evidence: { quote: 'launch May 10, 2027', start: 92, end: 111, verified: true },
        reason: null,
        related_question_id: null,
        related_question_text: null,
        downgraded: false,
      },
    ],
    unclear: [],
    missing: [],
    vague_terms: [],
    questions: [],
    brief_fields: [],
    deliverables: [],
    completeness: {
      resolved_count: 3,
      total_count: 9,
      explanation: 'Test completeness',
      categories: [],
    },
    evidence_stats: { total_quotes: 3, verified_quotes: 3, downgraded_count: 0 },
  };

  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Which extra pages do you need?',
      reason: 'Defines full page list',
      finding_ids: ['M1'],
      category: 'pages',
      priority: 'high',
      answer: 'Blog',
      resolved: true,
      clarification_status: 'decision_confirmed',
    },
    {
      id: 'Q2',
      question: 'Who writes the copy?',
      reason: 'Copy ownership',
      finding_ids: ['M2'],
      category: 'content',
      priority: 'medium',
      answer: 'Not sure yet',
      resolved: false,
      clarification_status: 'answer_received_unresolved',
    },
  ];

  const briefFields: BriefField[] = [
    {
      key: 'confirmed_requirements',
      label: 'Confirmed requirements',
      value: 'Homepage (C1); No online payments (C2); Launch May 10, 2027 (C3)',
      is_confirmed: true,
      source_finding_ids: ['C1', 'C2', 'C3'],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'pages',
      label: 'Pages or screens',
      value: 'Homepage; Blog',
      is_confirmed: true,
      source_finding_ids: ['C1'],
      asked_in_question_ids: ['Q1'],
      client_hint: null,
      edited_by_user: false,
      answered_by_question_id: 'Q1',
    },
    {
      key: 'confirmed_features',
      label: 'Confirmed features',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'deliverables',
      label: 'Deliverables',
      value: 'Homepage; Blog',
      is_confirmed: true,
      source_finding_ids: ['C1'],
      asked_in_question_ids: ['Q1'],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'deadline_constraints',
      label: 'Deadline and timeline',
      value: 'Launch May 10, 2027',
      is_confirmed: true,
      source_finding_ids: ['C3'],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'constraints',
      label: 'Constraints (budget, platform, tech, security)',
      value: 'No online payments',
      is_confirmed: true,
      source_finding_ids: ['C2'],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
  ];

  const deliverables: DeliverableItem[] = [
    {
      id: 'D1',
      text: 'Homepage',
      finding_id: 'C1',
      quote: 'Homepage',
      is_confirmed: true,
      completed: false,
    },
    {
      id: 'TBC-1',
      text: 'Blog',
      finding_id: 'M1',
      quote: null,
      is_confirmed: true,
      completed: false,
    },
  ];

  return { analysis, questions, briefFields, deliverables };
}

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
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
    this.store.set(key, value);
  }
}

describe('Scope Change Detection frontend integration & UI', () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('renders Scope Changes tab in WorkspaceHeader and full ScopeChangesPanel UI states including persistent Assess Impact button', () => {
    const fx = makeFixture();
    const headerHtml = renderToStaticMarkup(
      createElement(WorkspaceHeader, {
        analysis: fx.analysis,
        activeTab: 'scope',
        confirmedCount: 3,
        unclearCount: 0,
        missingCount: 0,
        questionCount: 2,
        openQuestionCount: 1,
        resolvedCategoryCount: 3,
        pendingScopeChangeCount: 2,
        hasUnsavedChanges: false,
        savedDraftAt: null,
        onGoHome: () => {},
        onNewAnalysis: () => {},
        onSaveDraft: () => {},
        onSelectTab: () => {},
      })
    );
    expect(headerHtml).toContain('id="tab-scope"');
    expect(headerHtml).toContain('Scope Changes');

    const compareResult: ScopeCompareResponsePayload = {
      new_message:
        'Add an admin dashboard, move launch to August 15, 2027, include Stripe checkout, remove the blog page, and maybe add dark mode.',
      normalized_message:
        'Add an admin dashboard, move launch to August 15, 2027, include Stripe checkout, remove the blog page, and maybe add dark mode.',
      baseline_count: 4,
      changes: [
        {
          id: 'SC1',
          change_type: 'added',
          title: 'Admin dashboard',
          description: 'New requirement proposed in client follow-up.',
          category: 'features',
          category_label: 'Features',
          evidence: { quote: 'Add an admin dashboard', start: 0, end: 22, verified: true },
          related_baseline_id: null,
          related_baseline_title: null,
          reason: 'Not present in baseline scope.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC2',
          change_type: 'changed',
          title: 'Move launch to August 15, 2027',
          description: 'Proposed deadline differs from confirmed Launch May 10, 2027.',
          category: 'deadline',
          category_label: 'Deadline',
          evidence: {
            quote: 'move launch to August 15, 2027',
            start: 24,
            end: 54,
            verified: true,
          },
          related_baseline_id: 'C3',
          related_baseline_title: 'Launch May 10, 2027',
          reason: 'Modifies existing confirmed deadline.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC3',
          change_type: 'conflict',
          title: 'Stripe checkout',
          description: 'Conflicts with No online payments.',
          category: 'features',
          category_label: 'Features',
          evidence: { quote: 'include Stripe checkout', start: 56, end: 79, verified: true },
          related_baseline_id: 'C2',
          related_baseline_title: 'No online payments',
          reason: 'Contradicts C2 regarding online payment.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC4',
          change_type: 'potential_removal',
          title: 'Remove: Blog',
          description: 'Client explicitly asked to remove Blog.',
          category: 'pages',
          category_label: 'Pages',
          evidence: { quote: 'remove the blog page', start: 81, end: 101, verified: true },
          related_baseline_id: 'Q1',
          related_baseline_title: 'Blog',
          reason: 'Explicit removal phrasing.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC5',
          change_type: 'needs_review',
          title: 'Dark mode',
          description: 'Tentative phrasing.',
          category: 'design_direction',
          category_label: 'Design direction',
          evidence: { quote: 'maybe add dark mode', start: 107, end: 126, verified: true },
          related_baseline_id: null,
          related_baseline_title: null,
          reason: 'Tentative wording.',
          needs_human_review: true,
          can_accept_as_confirmed: false,
        },
      ],
      unchanged_matches: [
        {
          quote: 'Keep Homepage',
          related_baseline_id: 'C1',
          related_baseline_title: 'Homepage',
          note: 'Matches existing confirmed requirement.',
        },
      ],
      summary: 'Detected 5 items.',
      warnings: [],
    };

    const baseline = buildScopeBaseline({
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
    });

    const panelHtml = renderToStaticMarkup(
      createElement(ScopeChangesPanel, {
        baselineItems: baseline,
        scopeSession: {
          newMessage: compareResult.new_message,
          result: compareResult,
          reviewDecisions: { SC1: 'pending', SC5: 'pending' },
          supersededBaselineIds: [],
          acceptedChanges: [],
          lastComparedAt: new Date().toISOString(),
        },
        isComparing: false,
        errorMessage: null,
        actionNotice: null,
        onChangeNewMessage: () => {},
        onCompare: () => {},
        onClearResults: () => {},
        onAcceptChange: () => {},
        onRejectChange: () => {},
        onKeepForClarification: () => {},
        onGoToBrief: () => {},
        onGoToQuestions: () => {},
      })
    );

    expect(panelHtml).toContain('Added requirement');
    expect(panelHtml).toContain('Changed requirement');
    expect(panelHtml).toContain('Conflict');
    expect(panelHtml).toContain('Potential removal');
    expect(panelHtml).toContain('Needs review');
    expect(panelHtml).toContain('Add an admin dashboard');
    expect(panelHtml).toContain('Accept change');
    expect(panelHtml).toContain('Reject change');
    expect(panelHtml).toContain('Keep for clarification');
    expect(panelHtml).toContain('Unchanged / matching existing requirements');

    // Second comparison returned 0 changes, but prior acceptedChanges still enable "Assess Project Impact"
    const secondRoundHtml = renderToStaticMarkup(
      createElement(ScopeChangesPanel, {
        baselineItems: baseline,
        scopeSession: {
          newMessage: 'Keep the homepage.',
          result: {
            new_message: 'Keep the homepage.',
            normalized_message: 'Keep the homepage.',
            baseline_count: baseline.length,
            changes: [],
            unchanged_matches: [
              {
                quote: 'Keep the homepage',
                related_baseline_id: 'C1',
                related_baseline_title: 'Homepage',
                note: 'Matches existing confirmed requirement.',
              },
            ],
            summary: 'No scope changes detected.',
            warnings: [],
          },
          reviewDecisions: {},
          supersededBaselineIds: [],
          acceptedChanges: appendAcceptedScopeChangeRecord(
            [],
            compareResult.changes[0],
            compareResult.new_message
          ),
          lastComparedAt: new Date().toISOString(),
        },
        isComparing: false,
        errorMessage: null,
        actionNotice: null,
        onChangeNewMessage: () => {},
        onCompare: () => {},
        onClearResults: () => {},
        onAcceptChange: () => {},
        onRejectChange: () => {},
        onKeepForClarification: () => {},
        onGoToBrief: () => {},
        onGoToQuestions: () => {},
        onGoToImpact: () => {},
      })
    );
    expect(secondRoundHtml).toContain('Assess Project Impact');
    expect(secondRoundHtml).not.toContain('Accept at least one scope change to assess impact" disabled');

    const loadingHtml = renderToStaticMarkup(
      createElement(ScopeChangesPanel, {
        baselineItems: baseline,
        scopeSession: createEmptyScopeSession(),
        isComparing: true,
        errorMessage: null,
        actionNotice: null,
        onChangeNewMessage: () => {},
        onCompare: () => {},
        onClearResults: () => {},
        onAcceptChange: () => {},
        onRejectChange: () => {},
        onKeepForClarification: () => {},
        onGoToBrief: () => {},
        onGoToQuestions: () => {},
      })
    );
    expect(loadingHtml).toContain('Comparing scope...');
    expect(loadingHtml).toContain('Comparing new client message against');
  });

  it('validates empty, short, and oversized messages consistently with backend limits', () => {
    expect(validateScopeMessage('')).toContain('Enter a new client message');
    expect(validateScopeMessage('   ')).toContain('Enter a new client message');
    expect(validateScopeMessage('hi')).toContain('too short');
    expect(validateScopeMessage('a'.repeat(MAX_SCOPE_MESSAGE_CHARS + 1))).toContain(
      'too long'
    );
    expect(validateScopeMessage('Please add an admin dashboard.')).toBeNull();
  });

  it('calls POST /scope/compare and handles API and network errors gracefully', async () => {
    const fx = makeFixture();
    const baseline = buildScopeBaseline({
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        new_message: 'Add an admin dashboard.',
        normalized_message: 'Add an admin dashboard.',
        baseline_count: baseline.length,
        changes: [],
        unchanged_matches: [],
        summary: 'No changes.',
        warnings: [],
      }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const ok = await compareScopeChanges({
      baseline_items: baseline,
      new_message: 'Add an admin dashboard.',
    });
    expect(ok.baseline_count).toBe(baseline.length);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/scope\/compare$/),
      expect.objectContaining({ method: 'POST' })
    );

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ detail: 'No confirmed baseline scope is available.' }),
    }) as unknown as typeof fetch;

    await expect(
      compareScopeChanges({ baseline_items: [], new_message: 'Add a page' })
    ).rejects.toThrowError(ApiError);

    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;

    await expect(
      compareScopeChanges({ baseline_items: baseline, new_message: 'Add a page' })
    ).rejects.toThrowError(/Cannot reach the BriefReady backend/);
  });

  it('builds baseline only from established requirements and excludes unresolved or superseded items', () => {
    const fx = makeFixture();
    const baseline = buildScopeBaseline({
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      supersededBaselineIds: ['C3'],
    });

    const ids = baseline.map((b) => b.id);
    expect(ids).toContain('C1');
    expect(ids).toContain('C2');
    expect(ids).toContain('Q1');
    expect(ids).not.toContain('Q2');
    expect(ids).not.toContain('C3');
  });

  it('preserves accepted changes and excludes rejected, pending, and unresolved changes from impact calculations', () => {
    const msg1 = 'Please add an admin dashboard, drop homepage, and maybe add dark mode.';
    const ch1: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'added',
      title: 'Admin dashboard',
      description: 'Add admin dashboard.',
      category: 'features',
      category_label: 'Features',
      evidence: { quote: 'add an admin dashboard', start: 7, end: 29, verified: true },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New feature.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };
    const chRejected: DetectedScopeChange = {
      id: 'SC2',
      change_type: 'potential_removal',
      title: 'Remove: Homepage',
      description: 'Drop homepage.',
      category: 'pages',
      category_label: 'Pages',
      evidence: { quote: 'drop homepage', start: 31, end: 44, verified: true },
      related_baseline_id: 'C1',
      related_baseline_title: 'Homepage',
      reason: 'Removal.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };
    const tentative: DetectedScopeChange = {
      id: 'SC3',
      change_type: 'needs_review',
      title: 'Dark mode',
      description: 'Maybe dark mode.',
      category: 'design_direction',
      category_label: 'Design direction',
      evidence: { quote: 'maybe add dark mode', start: 50, end: 69, verified: true },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'Tentative.',
      needs_human_review: true,
      can_accept_as_confirmed: false,
    };

    const afterFirstAccept = appendAcceptedScopeChangeRecord([], ch1, msg1);
    const afterDup = appendAcceptedScopeChangeRecord(afterFirstAccept, ch1, msg1);
    expect(afterDup).toHaveLength(1);
    expect(appendAcceptedScopeChangeRecord(afterDup, tentative, msg1)).toHaveLength(1);

    const fx = makeFixture();
    const msg2 = 'Also add a FAQ page.';
    const ch2: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'added',
      title: 'FAQ page',
      description: 'Add FAQ page.',
      category: 'pages',
      category_label: 'Pages',
      evidence: { quote: 'add a FAQ page', start: 5, end: 19, verified: true },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New page.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const afterSecondAccept = appendAcceptedScopeChangeRecord(afterDup, ch2, msg2);
    const session: ScopeChangeSessionState = {
      newMessage: msg1,
      result: {
        new_message: msg1,
        normalized_message: msg1,
        baseline_count: 4,
        changes: [ch1, chRejected, tentative],
        unchanged_matches: [],
        summary: '3 items.',
        warnings: [],
      },
      reviewDecisions: {
        SC1: 'accepted',
        SC2: 'rejected',
        SC3: 'kept_for_clarification',
      },
      supersededBaselineIds: [],
      acceptedChanges: afterSecondAccept,
      lastComparedAt: new Date().toISOString(),
    };

    const records = getAcceptedScopeChangeRecords(session);
    expect(records).toHaveLength(2);
    expect(records[0].change.title).toBe('Admin dashboard');
    expect(records[0].sourceMessage).toBe(msg1);
    expect(records[1].change.title).toBe('FAQ page');
    expect(records[1].sourceMessage).toBe(msg2);

    const acceptedOnly = getAcceptedScopeChanges(session);
    expect(acceptedOnly.map((c) => c.title)).toEqual(['Admin dashboard', 'FAQ page']);

    // Impact Change Request uses accepted changes only; kept_for_clarification stays in unresolved items
    const crDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: session,
      assessment: createEmptyImpactAssessment('Consulting Site'),
      approvalState: createInitialApprovalState(),
    });
    expect(crDoc.newlyAcceptedChanges.map((c) => c.title)).toEqual([
      'Admin dashboard',
      'FAQ page',
    ]);
    const unresolved = getUnresolvedClarificationItems({
      questions: fx.questions,
      scopeSession: session,
    });
    expect(unresolved.some((u) => u.includes('Dark mode'))).toBe(true);
  });

  it('resolves cross-category conflicts cleanly, removes superseded items from brief, and preserves historical baseline identity', () => {
    const fx = makeFixture();

    const conflictStripe: DetectedScopeChange = {
      id: 'SC3',
      change_type: 'conflict',
      title: 'Include Stripe checkout',
      description: 'Client now wants Stripe checkout.',
      category: 'features',
      category_label: 'Features',
      evidence: { quote: 'include Stripe checkout', start: 0, end: 23, verified: true },
      related_baseline_id: 'C2',
      related_baseline_title: 'No online payments',
      reason: 'Contradicts C2.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const updated = applyAcceptedScopeChange({
      change: conflictStripe,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
    });

    // Features updated and deliverable added
    expect(
      updated.briefFields.find((f) => f.key === 'confirmed_features')?.value
    ).toBe('Include Stripe checkout');
    expect(
      updated.deliverables.some((d) => d.text === 'Include Stripe checkout')
    ).toBe(true);

    // Cross-category superseded item ("No online payments" in `constraints`) is cleared from brief!
    const constraintsField = updated.briefFields.find(
      (f) => f.key === 'constraints'
    )!;
    expect(constraintsField.value).toBe('To be confirmed');
    expect(constraintsField.is_confirmed).toBe(false);
    expect(constraintsField.source_finding_ids).not.toContain('C2');

    // `confirmed_requirements` replaces C2 with SC3
    const confReq = updated.briefFields.find(
      (f) => f.key === 'confirmed_requirements'
    )!;
    expect(confReq.value).toContain('Include Stripe checkout (SC3)');
    expect(confReq.value).not.toContain('No online payments');
    expect(confReq.source_finding_ids).not.toContain('C2');

    // Original historical identity of C2 is STILL preserved in analysis.confirmed and Original Baseline Scope
    expect(fx.analysis.confirmed.find((f) => f.id === 'C2')?.title).toBe(
      'No online payments'
    );
    const origBaseline = buildOriginalBaselineScopeSnapshot({
      analysis: fx.analysis,
      questions: fx.questions,
    });
    expect(origBaseline.some((b) => b.id === 'C2' && b.title === 'No online payments')).toBe(
      true
    );

    // Active scope baseline excludes superseded C2 and includes new accepted feature
    const activeBaseline = buildScopeBaseline({
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: updated.briefFields,
      deliverables: updated.deliverables,
      supersededBaselineIds: ['C2'],
    });
    expect(activeBaseline.some((b) => b.id === 'C2')).toBe(false);
    expect(
      activeBaseline.some((b) => b.title === 'Include Stripe checkout')
    ).toBe(true);
  });

  it('accepts added, changed, conflict, and removal changes selectively without duplicating or dropping unrelated items', () => {
    const fx = makeFixture();

    const added: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'added',
      title: 'Admin dashboard',
      description: 'Add admin dashboard.',
      category: 'features',
      category_label: 'Features',
      evidence: { quote: 'Add an admin dashboard', start: 0, end: 22, verified: true },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New requirement.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const step1 = applyAcceptedScopeChange({
      change: added,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
    });
    expect(
      step1.briefFields.find((f) => f.key === 'confirmed_features')?.value
    ).toBe('Admin dashboard');
    expect(step1.deliverables.some((d) => d.text === 'Admin dashboard')).toBe(true);
    expect(step1.briefFields.find((f) => f.key === 'pages')?.value).toBe('Homepage; Blog');

    const step1Repeat = applyAcceptedScopeChange({
      change: added,
      briefFields: step1.briefFields,
      deliverables: step1.deliverables,
    });
    expect(
      step1Repeat.briefFields.find((f) => f.key === 'confirmed_features')?.value
    ).toBe('Admin dashboard');
    expect(
      step1Repeat.deliverables.filter((d) => d.text === 'Admin dashboard')
    ).toHaveLength(1);

    const changedDeadline: DetectedScopeChange = {
      id: 'SC2',
      change_type: 'changed',
      title: 'Launch August 15, 2027',
      description: 'Move deadline.',
      category: 'deadline',
      category_label: 'Deadline',
      evidence: { quote: 'move launch to August 15, 2027', start: 0, end: 30, verified: true },
      related_baseline_id: 'C3',
      related_baseline_title: 'Launch May 10, 2027',
      reason: 'Updated deadline.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const step2 = applyAcceptedScopeChange({
      change: changedDeadline,
      briefFields: step1.briefFields,
      deliverables: step1.deliverables,
    });
    expect(
      step2.briefFields.find((f) => f.key === 'deadline_constraints')?.value
    ).toBe('Launch August 15, 2027');

    const removeBlog: DetectedScopeChange = {
      id: 'SC3',
      change_type: 'potential_removal',
      title: 'Remove: Blog',
      description: 'Remove blog page.',
      category: 'pages',
      category_label: 'Pages',
      evidence: { quote: 'remove the blog page', start: 0, end: 20, verified: true },
      related_baseline_id: 'Q1',
      related_baseline_title: 'Blog',
      reason: 'Explicit removal.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const step3 = applyAcceptedScopeChange({
      change: removeBlog,
      briefFields: step2.briefFields,
      deliverables: step2.deliverables,
    });
    expect(step3.briefFields.find((f) => f.key === 'pages')?.value).toBe('Homepage');
    expect(step3.deliverables.some((d) => d.text === 'Blog')).toBe(false);
    expect(step3.deliverables.some((d) => d.text === 'Homepage')).toBe(true);
    expect(step3.deliverables.some((d) => d.text === 'Admin dashboard')).toBe(true);
  });

  it('creates version snapshots for accepted changes, supports restoring v1, and persists scopeSession across refresh', () => {
    const fx = makeFixture();
    const v1Res = recordMeaningfulVersion([], {
      projectId: 'proj_scope_1',
      summary: 'Initial verified extraction',
      resolvedCount: 3,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
    });
    expect(v1Res.versions).toHaveLength(1);

    const added: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'added',
      title: 'Admin dashboard',
      description: 'Add admin dashboard.',
      category: 'features',
      category_label: 'Features',
      evidence: { quote: 'Add an admin dashboard', start: 0, end: 22, verified: true },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New requirement.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const accepted = applyAcceptedScopeChange({
      change: added,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
    });

    const scopeAfterAccept = {
      newMessage: 'Add an admin dashboard.',
      result: null,
      reviewDecisions: { SC1: 'accepted' as const },
      supersededBaselineIds: [],
      acceptedChanges: appendAcceptedScopeChangeRecord(
        [],
        added,
        'Add an admin dashboard.'
      ),
      lastComparedAt: new Date().toISOString(),
    };

    const v2Res = recordMeaningfulVersion(v1Res.versions, {
      projectId: 'proj_scope_1',
      summary: 'Accepted scope change SC1: Admin dashboard',
      resolvedCount: 3,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      briefFields: accepted.briefFields,
      deliverables: accepted.deliverables,
      scopeSession: scopeAfterAccept,
    });

    expect(v2Res.created).toBe(true);
    expect(v2Res.versions).toHaveLength(2);
    expect(v2Res.versions[1].changedFields).toEqual(
      expect.arrayContaining([
        {
          label: 'Confirmed features',
          before: 'To be confirmed',
          after: 'Admin dashboard',
        },
      ])
    );

    const v2NoOp = recordMeaningfulVersion(v2Res.versions, {
      projectId: 'proj_scope_1',
      summary: 'Rejected or kept unresolved',
      resolvedCount: 3,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      briefFields: accepted.briefFields,
      deliverables: accepted.deliverables,
      scopeSession: {
        ...scopeAfterAccept,
        reviewDecisions: {
          SC1: 'accepted',
          SC2: 'rejected',
          SC3: 'kept_for_clarification',
        },
      },
    });
    expect(v2NoOp.created).toBe(false);

    const v1 = v2Res.versions[0];
    expect(v1.briefFields.find((f) => f.key === 'confirmed_features')?.value).toBe(
      'To be confirmed'
    );
    expect(v1.deliverables.some((d) => d.text === 'Admin dashboard')).toBe(false);

    const activeSnap: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId: 'proj_scope_1',
      savedAt: new Date().toISOString(),
      view: 'workspace',
      activeTab: 'scope',
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      answerDrafts: {},
      briefFields: accepted.briefFields,
      deliverables: accepted.deliverables,
      versions: v2Res.versions,
      hasUnsavedChanges: true,
      scopeSession: scopeAfterAccept,
    };
    expect(saveActiveWorkspace(activeSnap).ok).toBe(true);
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeTruthy();

    const loaded = loadActiveWorkspace();
    expect(loaded.ok).toBe(true);
    expect(loaded.data?.activeTab).toBe('scope');
    expect(loaded.data?.scopeSession?.reviewDecisions.SC1).toBe('accepted');
    expect(loaded.data?.scopeSession?.acceptedChanges).toHaveLength(1);
    expect(loaded.data?.versions).toHaveLength(2);
  });
});