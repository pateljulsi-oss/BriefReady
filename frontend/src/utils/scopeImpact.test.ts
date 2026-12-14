import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScopeChangesPanel from '../components/ScopeChangesPanel';
import ScopeImpactPanel from '../components/ScopeImpactPanel';
import WorkspaceHeader from '../components/WorkspaceHeader';
import { ApiError, downloadChangeRequestPdf } from '../services/api';
import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  SavedDraft,
  ScopeChangeSessionState,
} from '../types/analysis';
import {
  appendAcceptedScopeChangeRecord,
  createEmptyScopeSession,
} from './scopeChanges';
import {
  appendApprovalHistory,
  appendChangeRequestRevision,
  buildChangeRequestDocument,
  buildChangeRequestExportPayload,
  calculateImpactTotals,
  canTransitionApprovalStatus,
  createEmptyImpactAssessment,
  createInitialApprovalState,
  extractConfirmedBriefHints,
  getAcceptedScopeChanges,
  hasChangeRequestDivergedFromRevision,
  parseOptionalCalendarDate,
  transitionApprovalStatus,
} from './scopeImpact';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  DRAFT_STORAGE_KEY,
  loadActiveWorkspace,
  loadNamedDraft,
  recordMeaningfulVersion,
  saveActiveWorkspace,
  saveNamedDraft,
} from './versionHistory';

function makeScopeImpactFixture() {
  const analysis: AnalyzeResponse = {
    original_request: 'Build a consulting website with Homepage and booking.',
    normalized_request: 'Build a consulting website with Homepage and booking.',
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
    ],
    unclear: [],
    missing: [],
    vague_terms: [],
    questions: [],
    brief_fields: [],
    deliverables: [
      {
        id: 'D1',
        text: 'Homepage',
        finding_id: 'C1',
        quote: 'Homepage',
        is_confirmed: true,
        completed: false,
      },
    ],
    completeness: {
      resolved_count: 1,
      total_count: 9,
      explanation: 'Test',
      categories: [],
    },
    evidence_stats: { total_quotes: 1, verified_quotes: 1, downgraded_count: 0 },
  };

  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Which brand colors should be used?',
      reason: 'Design direction',
      finding_ids: ['M1'],
      category: 'design_direction',
      priority: 'medium',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
  ];

  const briefFields: BriefField[] = [
    {
      key: 'project_overview',
      label: 'Project overview',
      value: 'Consulting website',
      is_confirmed: true,
      source_finding_ids: ['C1'],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'constraints',
      label: 'Constraints',
      value: 'Budget max ₹25,000',
      is_confirmed: true,
      source_finding_ids: [],
      asked_in_question_ids: [],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'deadline_constraints',
      label: 'Deadline and timeline',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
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
      id: 'D-scope-SC1',
      text: 'Admin dashboard',
      finding_id: null,
      quote: 'Add an admin dashboard',
      is_confirmed: true,
      completed: false,
    },
  ];

  const followUpMsg =
    'Add an admin dashboard, add a FAQ page, drop booking, and maybe add dark mode.';
  const sc1Quote = 'Add an admin dashboard';
  const sc4Quote = 'add a FAQ page';
  const sc2Quote = 'drop booking';
  const sc3Quote = 'maybe add dark mode';

  const scopeSession: ScopeChangeSessionState = {
    newMessage: followUpMsg,
    result: {
      new_message: followUpMsg,
      normalized_message: followUpMsg,
      baseline_count: 1,
      changes: [
        {
          id: 'SC1',
          change_type: 'added',
          title: 'Admin dashboard',
          description: 'Client asked for an admin dashboard.',
          category: 'features',
          category_label: 'Features',
          evidence: {
            quote: sc1Quote,
            start: followUpMsg.indexOf(sc1Quote),
            end: followUpMsg.indexOf(sc1Quote) + sc1Quote.length,
            verified: true,
          },
          related_baseline_id: null,
          related_baseline_title: null,
          reason: 'Not in baseline scope.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC2',
          change_type: 'potential_removal',
          title: 'Remove: Booking',
          description: 'Rejected removal.',
          category: 'features',
          category_label: 'Features',
          evidence: {
            quote: sc2Quote,
            start: followUpMsg.indexOf(sc2Quote),
            end: followUpMsg.indexOf(sc2Quote) + sc2Quote.length,
            verified: true,
          },
          related_baseline_id: null,
          related_baseline_title: 'Booking',
          reason: 'Explicit removal.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
        {
          id: 'SC3',
          change_type: 'needs_review',
          title: 'Dark mode',
          description: 'Tentative suggestion.',
          category: 'design_direction',
          category_label: 'Design direction',
          evidence: {
            quote: sc3Quote,
            start: followUpMsg.indexOf(sc3Quote),
            end: followUpMsg.indexOf(sc3Quote) + sc3Quote.length,
            verified: true,
          },
          related_baseline_id: null,
          related_baseline_title: null,
          reason: 'Tentative wording.',
          needs_human_review: true,
          can_accept_as_confirmed: false,
        },
        {
          id: 'SC4',
          change_type: 'added',
          title: 'FAQ page',
          description: 'Second accepted page.',
          category: 'pages',
          category_label: 'Pages',
          evidence: {
            quote: sc4Quote,
            start: followUpMsg.indexOf(sc4Quote),
            end: followUpMsg.indexOf(sc4Quote) + sc4Quote.length,
            verified: true,
          },
          related_baseline_id: null,
          related_baseline_title: null,
          reason: 'Not in baseline scope.',
          needs_human_review: true,
          can_accept_as_confirmed: true,
        },
      ],
      unchanged_matches: [],
      summary: '4 items detected.',
      warnings: [],
    },
    reviewDecisions: {
      SC1: 'accepted',
      SC2: 'rejected',
      SC3: 'kept_for_clarification',
      SC4: 'pending',
    },
    supersededBaselineIds: [],
    lastComparedAt: '2026-12-14T10:00:00.000Z',
  };

  return { analysis, questions, briefFields, deliverables, scopeSession };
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

describe('Scope Impact Calculations & Validation', () => {
  it('calculates revised budget and effort accurately and distinguishes user-entered vs calculated values', () => {
    const assessment = {
      ...createEmptyImpactAssessment('Consulting Website'),
      currency: '₹',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
      effortUnit: 'working_days' as const,
      originalEffortInput: '30',
      additionalEffortInput: '5',
    };

    const result = calculateImpactTotals(assessment);
    expect(result.isValid).toBe(true);
    expect(result.originalBudget.value).toBe(25000);
    expect(result.originalBudget.formattedValue).toBe('₹25,000');
    expect(result.originalBudget.source).toBe('user_entered');

    expect(result.additionalCost.value).toBe(5000);
    expect(result.additionalCost.source).toBe('user_entered');

    expect(result.revisedBudget.value).toBe(30000);
    expect(result.revisedBudget.formattedValue).toBe('₹30,000');
    expect(result.revisedBudget.source).toBe('system_calculated');

    expect(result.originalEffort.value).toBe(30);
    expect(result.additionalEffort.value).toBe(5);
    expect(result.revisedEffort.value).toBe(35);
    expect(result.revisedEffort.formattedValue).toBe('35 working days');
    expect(result.revisedEffort.source).toBe('system_calculated');
  });

  it('handles decimal currency amounts accurately without floating-point drift', () => {
    const assessment = {
      ...createEmptyImpactAssessment('SaaS Portal'),
      currency: 'USD',
      originalBudgetInput: '1250.50',
      additionalCostInput: '499.75',
      effortUnit: 'hours' as const,
      originalEffortInput: '12.5',
      additionalEffortInput: '3.25',
    };

    const result = calculateImpactTotals(assessment);
    expect(result.isValid).toBe(true);
    expect(result.revisedBudget.value).toBe(1750.25);
    expect(result.revisedBudget.formattedValue).toBe('USD 1,750.25');
    expect(result.revisedEffort.value).toBe(15.75);
    expect(result.revisedEffort.formattedValue).toBe('15.75 hours');
  });

  it('shows "Not provided" for missing originals and optional empty fields without guessing', () => {
    const emptyAssessment = createEmptyImpactAssessment();
    const emptyResult = calculateImpactTotals(emptyAssessment);

    expect(emptyResult.isValid).toBe(true);
    expect(emptyResult.originalBudget.formattedValue).toBe('Not provided');
    expect(emptyResult.originalBudget.source).toBe('not_provided');
    expect(emptyResult.additionalCost.formattedValue).toBe('Not provided');
    expect(emptyResult.revisedBudget.formattedValue).toBe('Not provided');
    expect(emptyResult.revisedEffort.formattedValue).toBe('Not provided');
    expect(emptyResult.originalDeadline.value).toBe('Not provided');
    expect(emptyResult.revisedDeadline.value).toBe('Not provided');

    const partialResult = calculateImpactTotals({
      ...emptyAssessment,
      currency: 'EUR',
      additionalCostInput: '800',
    });
    expect(partialResult.additionalCost.formattedValue).toBe('EUR 800');
    expect(partialResult.originalBudget.formattedValue).toBe('Not provided');
    expect(partialResult.revisedBudget.formattedValue).toBe('Not provided');
    expect(partialResult.revisedBudget.source).toBe('not_provided');
  });

  it('rejects negative and non-numeric values with clear validation errors', () => {
    const badAssessment = {
      ...createEmptyImpactAssessment(),
      originalBudgetInput: '-500',
      additionalCostInput: 'abc',
      originalEffortInput: '-2',
      additionalEffortInput: '10..5',
    };

    const result = calculateImpactTotals(badAssessment);
    expect(result.isValid).toBe(false);
    expect(result.errors.originalBudgetInput).toContain('negative');
    expect(result.errors.additionalCostInput).toContain('non-negative number');
    expect(result.errors.originalEffortInput).toContain('negative');
    expect(result.errors.additionalEffortInput).toContain('non-negative number');
  });

  it('validates manually entered calendar dates, rejects invalid dates, preserves existing deadlines, and never auto-calculates deadlines from effort', () => {
    expect(parseOptionalCalendarDate('May 10, 2027', 'Original deadline')).toEqual({
      provided: true,
      value: 'May 10, 2027',
      isoDate: '2027-05-10',
    });
    expect(parseOptionalCalendarDate('2028-02-29', 'Revised deadline')).toEqual({
      provided: true,
      value: '2028-02-29',
      isoDate: '2028-02-29',
    });
    expect(parseOptionalCalendarDate('15 August 2027', 'Revised deadline')).toEqual({
      provided: true,
      value: '15 August 2027',
      isoDate: '2027-08-15',
    });

    for (const invalid of [
      '2027-02-29',
      '2027-02-30',
      '2027-04-31',
      '2027-13-01',
      'February 30, 2027',
      'April 31, 2027',
      '02/30/2027',
      '05/10/2027',
      'ASAP',
    ]) {
      const parsed = parseOptionalCalendarDate(invalid, 'Revised deadline');
      expect(parsed.error).toBeTruthy();
    }

    const invalidRes = calculateImpactTotals({
      ...createEmptyImpactAssessment('Web Portal'),
      originalDeadlineInput: 'February 30, 2027',
      revisedDeadlineInput: '2027-02-29',
    });
    expect(invalidRes.isValid).toBe(false);
    expect(invalidRes.errors.originalDeadlineInput).toContain('not a valid calendar date');
    expect(invalidRes.errors.revisedDeadlineInput).toContain('not a valid calendar date');
    expect(invalidRes.originalDeadline.value).toBe('Invalid date');
    expect(invalidRes.originalDeadline.source).toBe('not_provided');

    const withEffortOnly = calculateImpactTotals({
      ...createEmptyImpactAssessment('Web Portal'),
      effortUnit: 'working_days',
      originalEffortInput: '20',
      additionalEffortInput: '5',
      originalDeadlineInput: 'May 10, 2027',
      revisedDeadlineInput: '',
    });
    expect(withEffortOnly.isValid).toBe(true);
    expect(withEffortOnly.revisedEffort.source).toBe('system_calculated');
    expect(withEffortOnly.originalDeadline.value).toBe('May 10, 2027');
    expect(withEffortOnly.originalDeadline.source).toBe('user_entered');
    expect(withEffortOnly.originalDeadline.sourceLabel).toBe(
      'Manual date (entered by freelancer)'
    );
    expect(withEffortOnly.revisedDeadline.value).toBe('Not provided');
    expect(withEffortOnly.revisedDeadline.source).toBe('not_provided');

    const withManualRevised = calculateImpactTotals({
      ...createEmptyImpactAssessment('Web Portal'),
      effortUnit: 'working_days',
      originalEffortInput: '20',
      additionalEffortInput: '5',
      originalDeadlineInput: 'May 10, 2027',
      revisedDeadlineInput: 'June 1, 2027',
    });
    expect(withManualRevised.isValid).toBe(true);
    expect(withManualRevised.revisedDeadline.value).toBe('June 1, 2027');
    expect(withManualRevised.revisedDeadline.source).toBe('user_entered');
    expect(withManualRevised.revisedDeadline.sourceLabel).toBe(
      'Manual date (entered by freelancer)'
    );
  });

  it('extracts confirmed brief hints without auto-populating user assessment fields', () => {
    const fx = makeScopeImpactFixture();
    const hints = extractConfirmedBriefHints(fx.briefFields);
    expect(hints.confirmedConstraintHint).toBe('Budget max ₹25,000');
    expect(hints.suggestedCurrency).toBe('INR');
    expect(hints.confirmedDeadlineHint).toBeNull();
    expect(hints.confirmedDeadlineReference).toBeNull();

    const withBriefDate = fx.briefFields.map((f) =>
      f.key === 'deadline_constraints'
        ? { ...f, value: 'Launch May 10, 2027', is_confirmed: true }
        : f
    );
    const dateHints = extractConfirmedBriefHints(withBriefDate);
    expect(dateHints.confirmedDeadlineHint).toBe('May 10, 2027');
    expect(dateHints.confirmedDeadlineReference).toBe('Launch May 10, 2027');

    const withRelativeTimeline = fx.briefFields.map((f) =>
      f.key === 'deadline_constraints'
        ? { ...f, value: 'within 6 weeks', is_confirmed: true }
        : f
    );
    const relHints = extractConfirmedBriefHints(withRelativeTimeline);
    expect(relHints.confirmedDeadlineHint).toBeNull();
    expect(relHints.confirmedDeadlineReference).toBe('within 6 weeks');

    const empty = createEmptyImpactAssessment();
    expect(empty.originalBudgetInput).toBe('');
    expect(empty.currency).toBe('');
  });
});

describe('Accepted-Only Filtering, Multiple Changes & Change Request Revisions', () => {
  it('includes only accepted scope changes, handles multiple accepted items, and preserves prior CR revisions', () => {
    const fx = makeScopeImpactFixture();
    fx.scopeSession.reviewDecisions.SC4 = 'accepted';
    const updatedDeliverables: DeliverableItem[] = [
      ...fx.deliverables,
      {
        id: 'D-scope-SC4',
        text: 'FAQ page',
        finding_id: null,
        quote: 'add a FAQ page',
        is_confirmed: true,
        completed: false,
      },
    ];

    const accepted = getAcceptedScopeChanges(fx.scopeSession);
    expect(accepted.map((c) => c.id)).toEqual(['SC1', 'SC4']);

    const assessment1 = {
      ...createEmptyImpactAssessment('Consulting Website'),
      currency: 'INR',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
    };

    const doc1 = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: updatedDeliverables,
      scopeSession: fx.scopeSession,
      assessment: assessment1,
      approvalState: createInitialApprovalState(),
      createdAt: '2026-12-14T11:00:00.000Z',
    });

    expect(doc1.projectName).toBe('Consulting Website');
    expect(doc1.originalApprovedScope.map((s) => s.title)).toEqual(['Homepage']);
    expect(doc1.newlyAcceptedChanges.map((c) => c.id)).toEqual(['SC1', 'SC4']);
    expect(doc1.originalDeliverables.map((d) => d.text)).toEqual(['Homepage']);
    expect(doc1.revisedDeliverables.map((d) => d.text)).toEqual([
      'Homepage',
      'Admin dashboard',
      'FAQ page',
    ]);
    expect(doc1.impact.revisedBudget.formattedValue).toBe('INR 30,000');
    expect(doc1.itemsRequiringClarification).toHaveLength(2);
    expect(doc1.approvalStatus).toBe('draft');
    expect(doc1.isClientApproved).toBe(false);
    expect(doc1.approvalNotice).toContain('does not constitute client approval');

    const cr1 = appendChangeRequestRevision({
      existing: [],
      document: doc1,
      assessment: assessment1,
      revisionNote: 'Initial estimate',
      nowIso: '2026-12-14T11:05:00.000Z',
    });
    expect(cr1.revisions).toHaveLength(1);
    expect(cr1.created.label).toBe('CR-v1');

    const assessment2 = {
      ...assessment1,
      additionalCostInput: '7500',
    };
    const doc2 = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: updatedDeliverables,
      scopeSession: fx.scopeSession,
      assessment: assessment2,
      approvalState: createInitialApprovalState(),
      createdAt: '2026-12-14T11:30:00.000Z',
    });
    const cr2 = appendChangeRequestRevision({
      existing: cr1.revisions,
      document: doc2,
      assessment: assessment2,
      revisionNote: 'Updated FAQ + admin cost',
      nowIso: '2026-12-14T11:30:00.000Z',
    });

    expect(cr2.revisions).toHaveLength(2);
    expect(cr2.revisions[0].document.impact.revisedBudget.formattedValue).toBe(
      'INR 30,000'
    );
    expect(cr2.revisions[1].label).toBe('CR-v2');
    expect(cr2.revisions[1].document.impact.revisedBudget.formattedValue).toBe(
      'INR 32,500'
    );
  });
});

describe('Approval Integrity, Revision Linking & Exact-Offset Export Payload', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requires a saved, up-to-date CR revision before submitting for or recording approval', () => {
    const fx = makeScopeImpactFixture();
    const state = createInitialApprovalState();

    const noRevision = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: null,
      existingHistory: [],
    });
    expect(noRevision.ok).toBe(false);
    expect(noRevision.error).toContain('Save a Change Request revision');

    const assessment = createEmptyImpactAssessment('Consulting Website');
    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: state,
    });
    const rev1 = appendChangeRequestRevision({
      existing: [],
      document: doc,
      assessment,
    });

    const staleRevision = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: rev1.created,
      hasUnsavedRevisionChanges: true,
      existingHistory: [],
    });
    expect(staleRevision.ok).toBe(false);
    expect(staleRevision.error).toContain('Save a new Change Request revision');
  });

  it('invalidates prior Approved status when scope changes after approval while preserving CR-v1 and approval history', () => {
    const fx = makeScopeImpactFixture();
    const msg1 = fx.scopeSession.newMessage;
    const sc1 = fx.scopeSession.result!.changes[0];
    const records1 = appendAcceptedScopeChangeRecord([], sc1, msg1);
    const assessment1 = {
      ...createEmptyImpactAssessment('Consulting Website'),
      currency: 'INR',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
    };

    const session1: ScopeChangeSessionState = {
      ...fx.scopeSession,
      acceptedChanges: records1,
    };

    let state = createInitialApprovalState();
    let history: ApprovalHistoryEntry[] = [];
    const doc1 = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: session1,
      assessment: assessment1,
      approvalState: state,
    });
    const rev1 = appendChangeRequestRevision({
      existing: [],
      document: doc1,
      assessment: assessment1,
    });

    const sub1 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: rev1.created,
      existingHistory: history,
    });
    state = sub1.nextApprovalState!;
    history = appendApprovalHistory(history, sub1.historyEntry!);

    const app1 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'approved',
      acceptedChangesCount: 1,
      approvalDate: '2026-12-14',
      approvalNotes: 'Client approved CR-v1.',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(app1.ok).toBe(true);
    state = app1.nextApprovalState!;
    history = appendApprovalHistory(history, app1.historyEntry!);
    expect(history[1].changeRequestVersionLabel).toBe('CR-v1');

    const msg2 = 'Please also add a FAQ page.';
    const faqQuote = 'add a FAQ page';
    const faqChange = {
      id: 'SC1',
      change_type: 'added' as const,
      title: 'FAQ page',
      description: 'Add FAQ page.',
      category: 'pages' as const,
      category_label: 'Pages',
      evidence: {
        quote: faqQuote,
        start: msg2.indexOf(faqQuote),
        end: msg2.indexOf(faqQuote) + faqQuote.length,
        verified: true,
      },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New page requested.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const records2 = appendAcceptedScopeChangeRecord(records1, faqChange, msg2);
    const session2: ScopeChangeSessionState = {
      ...session1,
      newMessage: msg2,
      acceptedChanges: records2,
    };

    expect(
      hasChangeRequestDivergedFromRevision({
        latestRevision: rev1.created,
        acceptedRecords: records2,
        assessment: assessment1,
      })
    ).toBe(true);

    const reapprovalReq = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'revision_requested',
      acceptedChangesCount: records2.length,
      approvalDate: '2026-12-14',
      approvalNotes: 'Scope updated with FAQ page — requires re-approval.',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(reapprovalReq.ok).toBe(true);
    state = reapprovalReq.nextApprovalState!;
    history = appendApprovalHistory(history, reapprovalReq.historyEntry!);

    // Stale decision date is cleared on revision_requested while preserved on APR-2
    expect(state.status).toBe('revision_requested');
    expect(state.approvalDate).toBe('');
    expect(history[2].approvalDate).toBeNull();
    expect(rev1.revisions).toHaveLength(1);
    expect(history).toHaveLength(3);
    expect(history[1].toStatus).toBe('approved');
    expect(history[1].approvalDate).toBe('2026-12-14');
    expect(history[1].changeRequestVersionLabel).toBe('CR-v1');
    expect(history[2].fromStatus).toBe('approved');
    expect(history[2].toStatus).toBe('revision_requested');

    const workingDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: session2,
      assessment: assessment1,
      approvalState: state,
      hasUnsavedRevisionChanges: true,
    });
    expect(workingDoc.isClientApproved).toBe(false);
    expect(workingDoc.approvalStatus).toBe('revision_requested');

    const rev2 = appendChangeRequestRevision({
      existing: rev1.revisions,
      document: workingDoc,
      assessment: assessment1,
      revisionNote: 'Added FAQ page',
    });
    expect(rev2.created.label).toBe('CR-v2');

    const sub2 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: records2.length,
      activeRevision: rev2.created,
      hasUnsavedRevisionChanges: false,
      existingHistory: history,
    });
    expect(sub2.ok).toBe(true);
    state = sub2.nextApprovalState!;
    history = appendApprovalHistory(history, sub2.historyEntry!);

    // Stale awaiting_client_approval also becomes revision_requested when unsaved changes exist
    const staleAwaitingDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: session2,
      assessment: assessment1,
      approvalState: state,
      hasUnsavedRevisionChanges: true,
    });
    expect(staleAwaitingDoc.approvalStatus).toBe('revision_requested');
    expect(staleAwaitingDoc.approvalDate).toBeNull();

    const app2 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'approved',
      acceptedChangesCount: records2.length,
      approvalDate: '2026-12-15',
      approvalNotes: 'Approved CR-v2.',
      activeRevision: rev2.created,
      hasUnsavedRevisionChanges: false,
      existingHistory: history,
    });
    expect(app2.ok).toBe(true);
    history = appendApprovalHistory(history, app2.historyEntry!);
    expect(history[4].changeRequestVersionLabel).toBe('CR-v2');

    const exportPayload = buildChangeRequestExportPayload(workingDoc, 'CR-v2');
    expect(exportPayload.accepted_changes).toHaveLength(2);
    for (const ch of exportPayload.accepted_changes) {
      expect(ch.review_status).toBe('accepted');
      expect(ch.source_message.slice(ch.evidence_start, ch.evidence_end)).toBe(
        ch.evidence_quote
      );
    }
  });

  it('clears stale decision date when resetting to draft and keeps CR revisions and approval history strictly append-only', () => {
    const fx = makeScopeImpactFixture();
    const assessment = createEmptyImpactAssessment('Consulting Website');
    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: createInitialApprovalState(),
    });
    const r1 = appendChangeRequestRevision({ existing: [], document: doc, assessment });
    Object.freeze(r1.revisions);
    Object.freeze(r1.revisions[0]);

    const t1 = transitionApprovalStatus({
      currentState: createInitialApprovalState(),
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: r1.created,
      existingHistory: [],
    });
    const t2 = transitionApprovalStatus({
      currentState: t1.nextApprovalState!,
      nextStatus: 'approved',
      acceptedChangesCount: 1,
      approvalDate: '2026-12-14',
      approvalNotes: 'Approved CR-v1',
      activeRevision: r1.created,
      existingHistory: [t1.historyEntry!],
    });
    const h2 = appendApprovalHistory([t1.historyEntry!], t2.historyEntry!);
    Object.freeze(h2);

    // Transitioning approved -> draft clears active approvalDate even if UI passed stale date
    const t3 = transitionApprovalStatus({
      currentState: t2.nextApprovalState!,
      nextStatus: 'draft',
      acceptedChangesCount: 1,
      approvalDate: '2026-12-14',
      approvalNotes: 'Reopened as draft',
      activeRevision: r1.created,
      existingHistory: h2,
    });
    expect(t3.ok).toBe(true);
    expect(t3.nextApprovalState?.status).toBe('draft');
    expect(t3.nextApprovalState?.approvalDate).toBe('');
    expect(t3.historyEntry?.approvalDate).toBeNull();

    const h3 = appendApprovalHistory(h2, t3.historyEntry!);
    expect(h3).toHaveLength(3);
    expect(h3[1].approvalDate).toBe('2026-12-14');

    const r2 = appendChangeRequestRevision({
      existing: r1.revisions,
      document: doc,
      assessment,
    });
    expect(r2.revisions).toHaveLength(2);
    expect(r2.revisions[0].label).toBe('CR-v1');
    expect(r2.revisions[1].label).toBe('CR-v2');
  });

  it('enforces allowed status transitions including rejected and revision_requested flows', () => {
    expect(canTransitionApprovalStatus('draft', 'awaiting_client_approval')).toBe(true);
    expect(canTransitionApprovalStatus('draft', 'approved')).toBe(false);
    expect(canTransitionApprovalStatus('draft', 'rejected')).toBe(false);
    expect(canTransitionApprovalStatus('rejected', 'approved')).toBe(false);
    expect(canTransitionApprovalStatus('rejected', 'draft')).toBe(true);
    expect(canTransitionApprovalStatus('awaiting_client_approval', 'approved')).toBe(true);
    expect(canTransitionApprovalStatus('awaiting_client_approval', 'rejected')).toBe(true);
    expect(
      canTransitionApprovalStatus('awaiting_client_approval', 'revision_requested')
    ).toBe(true);
    expect(
      canTransitionApprovalStatus('revision_requested', 'awaiting_client_approval')
    ).toBe(true);

    const fx = makeScopeImpactFixture();
    let state = createInitialApprovalState();
    let history: ApprovalHistoryEntry[] = [];
    const assessment = createEmptyImpactAssessment('Consulting Website');
    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: state,
    });
    const rev1 = appendChangeRequestRevision({
      existing: [],
      document: doc,
      assessment,
    });

    const t1 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(t1.ok).toBe(true);
    state = t1.nextApprovalState!;
    history = appendApprovalHistory(history, t1.historyEntry!);

    const t2 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'revision_requested',
      acceptedChangesCount: 1,
      approvalNotes: 'Client asked for lower cost option.',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(t2.ok).toBe(true);
    state = t2.nextApprovalState!;
    history = appendApprovalHistory(history, t2.historyEntry!);

    const t3 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(t3.ok).toBe(true);
    state = t3.nextApprovalState!;
    history = appendApprovalHistory(history, t3.historyEntry!);

    const t4 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'rejected',
      acceptedChangesCount: 1,
      approvalDate: '2026-12-15',
      approvalNotes: 'Deferred to phase 2.',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(t4.ok).toBe(true);
    state = t4.nextApprovalState!;
    history = appendApprovalHistory(history, t4.historyEntry!);

    expect(state.status).toBe('rejected');
    expect(history).toHaveLength(4);
    expect(history[3].toStatus).toBe('rejected');
    expect(history[3].notes).toBe('Deferred to phase 2.');
  });

  it('requires valid date for approved status and sends exact-offset payload via downloadChangeRequestPdf', async () => {
    const fx = makeScopeImpactFixture();
    let state = createInitialApprovalState();
    let history: ApprovalHistoryEntry[] = [];
    const assessment = {
      ...createEmptyImpactAssessment('Consulting Website'),
      currency: 'INR',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
    };
    const initialDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: state,
    });
    const rev1 = appendChangeRequestRevision({
      existing: [],
      document: initialDoc,
      assessment,
    });

    const t1 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: rev1.created,
      existingHistory: history,
    });
    state = t1.nextApprovalState!;
    history = appendApprovalHistory(history, t1.historyEntry!);

    const missingDate = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'approved',
      acceptedChangesCount: 1,
      approvalDate: '',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(missingDate.ok).toBe(false);

    const invalidLeapDate = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'approved',
      acceptedChangesCount: 1,
      approvalDate: '2027-02-29',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(invalidLeapDate.ok).toBe(false);

    const t2 = transitionApprovalStatus({
      currentState: state,
      nextStatus: 'approved',
      acceptedChangesCount: 1,
      approvalDate: '2026-12-14',
      approvalNotes: 'Approved via email.',
      activeRevision: rev1.created,
      existingHistory: history,
    });
    expect(t2.ok).toBe(true);
    state = t2.nextApprovalState!;
    history = appendApprovalHistory(history, t2.historyEntry!);

    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: state,
      createdAt: '2026-12-14T12:00:00.000Z',
    });

    const payload = buildChangeRequestExportPayload(doc, 'CR-v1');
    expect(payload.project_name).toBe('Consulting Website');
    expect(payload.revised_budget.formatted_value).toBe('INR 30,000');
    expect(payload.revised_budget.source).toBe('system_calculated');
    expect(payload.approval_status).toBe('approved');
    expect(payload.approval_date).toBe('2026-12-14');
    expect(payload.accepted_changes[0].review_status).toBe('accepted');
    expect(
      payload.accepted_changes[0].source_message.slice(
        payload.accepted_changes[0].evidence_start,
        payload.accepted_changes[0].evidence_end
      )
    ).toBe(payload.accepted_changes[0].evidence_quote);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const blob = await downloadChangeRequestPdf(payload);
    expect(blob.size).toBeGreaterThan(0);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/export\/change-request\/pdf$/),
      expect.objectContaining({ method: 'POST' })
    );

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ detail: 'Invalid approval_date.' }),
    }) as unknown as typeof fetch;

    await expect(downloadChangeRequestPdf(payload)).rejects.toThrowError(ApiError);
  });
});

describe('ScopeImpactPanel UI, Persistence, Draft Resume & Version Restore Safety', () => {
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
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

  it('renders Scope Impact tab, Assess Project Impact CTA, empty state, and source-labeled document preview including manual deadline alerts', () => {
    const fx = makeScopeImpactFixture();
    const headerHtml = renderToStaticMarkup(
      createElement(WorkspaceHeader, {
        analysis: fx.analysis,
        activeTab: 'impact',
        confirmedCount: 1,
        unclearCount: 0,
        missingCount: 0,
        questionCount: 1,
        openQuestionCount: 1,
        resolvedCategoryCount: 1,
        acceptedScopeChangeCount: 1,
        hasUnsavedChanges: false,
        savedDraftAt: null,
        onGoHome: () => {},
        onNewAnalysis: () => {},
        onSaveDraft: () => {},
        onSelectTab: () => {},
      })
    );
    expect(headerHtml).toContain('id="tab-impact"');
    expect(headerHtml).toContain('Scope Impact');

    const scopePanelHtml = renderToStaticMarkup(
      createElement(ScopeChangesPanel, {
        baselineItems: [],
        scopeSession: fx.scopeSession,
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
    expect(scopePanelHtml).toContain('Assess Project Impact');

    const emptyDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.analysis.deliverables,
      scopeSession: createEmptyScopeSession(),
      assessment: createEmptyImpactAssessment(),
      approvalState: createInitialApprovalState(),
      createdAt: '2026-12-14T12:00:00.000Z',
    });
    const emptyHtml = renderToStaticMarkup(
      createElement(ScopeImpactPanel, {
        acceptedChanges: [],
        changeRequestDoc: emptyDoc,
        assessment: createEmptyImpactAssessment(),
        briefHints: extractConfirmedBriefHints(fx.briefFields),
        approvalState: createInitialApprovalState(),
        approvalHistory: [],
        changeRequestVersions: [],
        isExportingPdf: false,
        exportError: null,
        actionNotice: null,
        approvalError: null,
        onUpdateAssessment: () => {},
        onSaveRevision: () => {},
        onExportPdf: () => {},
        onTransitionApproval: () => {},
        onGoToScopeChanges: () => {},
      })
    );
    expect(emptyHtml).toContain('No accepted scope changes are available yet');
    expect(emptyHtml).toContain('Review Scope Changes');

    const assessment = {
      ...createEmptyImpactAssessment('Consulting Website'),
      currency: 'INR',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
      originalEffortInput: '30',
      additionalEffortInput: '5',
      originalDeadlineInput: 'May 10, 2027',
      revisedDeadlineInput: 'May 20, 2027',
    };
    const popDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment,
      approvalState: createInitialApprovalState(),
      createdAt: '2026-12-14T12:00:00.000Z',
    });
    const popHtml = renderToStaticMarkup(
      createElement(ScopeImpactPanel, {
        acceptedChanges: getAcceptedScopeChanges(fx.scopeSession),
        changeRequestDoc: popDoc,
        assessment,
        briefHints: extractConfirmedBriefHints(fx.briefFields),
        approvalState: createInitialApprovalState(),
        approvalHistory: [],
        changeRequestVersions: [],
        hasUnsavedRevisionChanges: true,
        latestApprovedEvent: {
          id: 'APR-1',
          timestamp: '2026-12-14T11:00:00.000Z',
          fromStatus: 'awaiting_client_approval',
          toStatus: 'approved',
          changeRequestVersionId: 'CR-v1',
          changeRequestVersionLabel: 'CR-v1',
          approvalDate: '2026-12-14',
          notes: 'Prior approval',
          recordedBy: 'freelancer_manual',
        },
        isExportingPdf: false,
        exportError: null,
        actionNotice: null,
        approvalError: null,
        onUpdateAssessment: () => {},
        onSaveRevision: () => {},
        onExportPdf: () => {},
        onTransitionApproval: () => {},
        onGoToScopeChanges: () => {},
      })
    );
    expect(popHtml).toContain('INR 30,000');
    expect(popHtml).toContain('35 working days');
    expect(popHtml).toContain('Entered by freelancer');
    expect(popHtml).toContain('Manual date (entered by freelancer)');
    expect(popHtml).toContain('BriefReady never auto-calculates deadlines');
    expect(popHtml).toContain('System-calculated (Original + Additional)');
    expect(popHtml).toContain('Export Change Request PDF');
    expect(popHtml).toContain('does not constitute client approval');
    expect(popHtml).toContain('New approval cycle required');

    const badDeadlineAssessment = {
      ...assessment,
      revisedDeadlineInput: 'February 30, 2027',
    };
    const badDeadlineDoc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment: badDeadlineAssessment,
      approvalState: createInitialApprovalState(),
      createdAt: '2026-12-14T12:00:00.000Z',
    });
    const badDeadlineHtml = renderToStaticMarkup(
      createElement(ScopeImpactPanel, {
        acceptedChanges: getAcceptedScopeChanges(fx.scopeSession),
        changeRequestDoc: badDeadlineDoc,
        assessment: badDeadlineAssessment,
        briefHints: extractConfirmedBriefHints(fx.briefFields),
        approvalState: createInitialApprovalState(),
        approvalHistory: [],
        changeRequestVersions: [],
        isExportingPdf: false,
        exportError: null,
        actionNotice: null,
        approvalError: null,
        onUpdateAssessment: () => {},
        onSaveRevision: () => {},
        onExportPdf: () => {},
        onTransitionApproval: () => {},
        onGoToScopeChanges: () => {},
      })
    );
    expect(badDeadlineHtml).toContain('is not a valid calendar date');
  });

  it('persists impactAssessment, changeRequestVersions, and append-only approvalHistory across refresh and draft resume without erasing them on version restore', () => {
    const fx = makeScopeImpactFixture();
    const assessmentV1 = createEmptyImpactAssessment('Consulting Website');
    const v1 = recordMeaningfulVersion([], {
      projectId: 'proj_impact_1',
      summary: 'Initial verified extraction',
      resolvedCount: 1,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.analysis.deliverables,
      scopeSession: createEmptyScopeSession(),
      impactAssessment: assessmentV1,
    });

    const assessmentV2 = {
      ...assessmentV1,
      currency: 'INR',
      originalBudgetInput: '25000',
      additionalCostInput: '5000',
    };
    const v2 = recordMeaningfulVersion(v1.versions, {
      projectId: 'proj_impact_1',
      summary: 'Saved Change Request revision CR-v1',
      resolvedCount: 1,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      impactAssessment: assessmentV2,
    });

    expect(v2.created).toBe(true);
    expect(v2.versions[1].changedFields).toEqual(
      expect.arrayContaining([
        {
          label: 'Impact: Additional cost',
          before: 'Not provided',
          after: '5000',
        },
      ])
    );

    let approvalState = createInitialApprovalState();
    let approvalHistory: ApprovalHistoryEntry[] = [];
    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: fx.scopeSession,
      assessment: assessmentV2,
      approvalState,
    });
    const cr = appendChangeRequestRevision({
      existing: [],
      document: doc,
      assessment: assessmentV2,
    });
    const t1 = transitionApprovalStatus({
      currentState: approvalState,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: cr.created,
      existingHistory: approvalHistory,
    });
    approvalState = t1.nextApprovalState!;
    approvalHistory = appendApprovalHistory(approvalHistory, t1.historyEntry!);

    const activeSnap: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId: 'proj_impact_1',
      savedAt: new Date().toISOString(),
      view: 'workspace',
      activeTab: 'impact',
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: [],
      missingFindings: [],
      questions: fx.questions,
      answerDrafts: {},
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      versions: v2.versions,
      hasUnsavedChanges: true,
      scopeSession: fx.scopeSession,
      impactAssessment: assessmentV2,
      approvalState,
      changeRequestVersions: cr.revisions,
      approvalHistory,
    };
    expect(saveActiveWorkspace(activeSnap).ok).toBe(true);
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeTruthy();

    const loadedActive = loadActiveWorkspace();
    expect(loadedActive.ok).toBe(true);
    expect(loadedActive.data?.activeTab).toBe('impact');
    expect(loadedActive.data?.impactAssessment?.additionalCostInput).toBe('5000');
    expect(loadedActive.data?.approvalState?.status).toBe('awaiting_client_approval');
    expect(loadedActive.data?.changeRequestVersions).toHaveLength(1);
    expect(loadedActive.data?.approvalHistory).toHaveLength(1);

    const draft: SavedDraft = {
      projectId: 'proj_impact_1',
      savedAt: new Date().toISOString(),
      step: 'review',
      reviewTab: 'impact',
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      versions: v2.versions,
      scopeSession: fx.scopeSession,
      impactAssessment: assessmentV2,
      approvalState,
      changeRequestVersions: cr.revisions,
      approvalHistory,
    };
    expect(saveNamedDraft(draft).ok).toBe(true);
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeTruthy();

    const loadedDraft = loadNamedDraft();
    expect(loadedDraft.ok).toBe(true);
    expect(loadedDraft.data?.reviewTab).toBe('impact');
    expect(loadedDraft.data?.changeRequestVersions).toHaveLength(1);
    expect(loadedDraft.data?.approvalHistory).toHaveLength(1);

    const restoredV1 = v2.versions[0];
    expect(restoredV1.impactAssessment?.additionalCostInput).toBe('');
    expect('approvalHistory' in restoredV1).toBe(false);
    expect('changeRequestVersions' in restoredV1).toBe(false);
  });
});