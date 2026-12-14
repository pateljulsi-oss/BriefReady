import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import TraceabilityPanel from '../components/TraceabilityPanel';
import WorkspaceHeader from '../components/WorkspaceHeader';
import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  DetectedScopeChange,
  Finding,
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
  createEmptyImpactAssessment,
  createInitialApprovalState,
  transitionApprovalStatus,
} from './scopeImpact';
import {
  buildTraceabilityAnalysis,
  createEmptyTraceabilityState,
  filterTraceabilityRecords,
  updateRequirementOverride,
} from './traceability';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  DRAFT_STORAGE_KEY,
  loadActiveWorkspace,
  loadNamedDraft,
  recordMeaningfulVersion,
  saveActiveWorkspace,
  saveNamedDraft,
} from './versionHistory';

function makeTraceabilityFixture() {
  const rawRequest =
    'Build a store website supporting user registration, password reset, and launch May 10, 2027. Need modern styling.';
  const regQuote = 'user registration';
  const resetQuote = 'password reset';
  const deadlineQuote = 'launch May 10, 2027';
  const modernQuote = 'modern';

  const confirmed: Finding[] = [
    {
      id: 'C1',
      status: 'confirmed',
      title: 'User registration',
      description: 'Website must support user registration.',
      category: 'features',
      category_label: 'Features',
      priority: 'high',
      evidence: {
        quote: regQuote,
        start: rawRequest.indexOf(regQuote),
        end: rawRequest.indexOf(regQuote) + regQuote.length,
        verified: true,
        claim_supported: true,
      },
      reason: null,
      related_question_id: null,
      related_question_text: null,
      downgraded: false,
    },
    {
      id: 'C2',
      status: 'confirmed',
      title: 'Password reset',
      description: 'Users should be able to reset their passwords.',
      category: 'features',
      category_label: 'Features',
      priority: 'high',
      evidence: {
        quote: resetQuote,
        start: rawRequest.indexOf(resetQuote),
        end: rawRequest.indexOf(resetQuote) + resetQuote.length,
        verified: true,
        claim_supported: true,
      },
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
      evidence: {
        quote: deadlineQuote,
        start: rawRequest.indexOf(deadlineQuote),
        end: rawRequest.indexOf(deadlineQuote) + deadlineQuote.length,
        verified: true,
        claim_supported: true,
      },
      reason: null,
      related_question_id: null,
      related_question_text: null,
      downgraded: false,
    },
  ];

  const unclear: Finding[] = [
    {
      id: 'U1',
      status: 'unclear',
      title: 'Visual style',
      description: 'Client requested modern styling without references.',
      category: 'design_direction',
      category_label: 'Design direction',
      priority: 'medium',
      evidence: {
        quote: modernQuote,
        start: rawRequest.indexOf(modernQuote),
        end: rawRequest.indexOf(modernQuote) + modernQuote.length,
        verified: true,
      },
      reason: '"modern" has no concrete visual meaning',
      related_question_id: 'Q1',
      related_question_text: 'Share 2-3 reference websites?',
      downgraded: false,
      resolved_by_user: false,
    },
  ];

  const missing: Finding[] = [
    {
      id: 'M1',
      status: 'missing',
      title: 'Number and names of pages',
      description: 'No page count or screen list specified.',
      category: 'pages',
      category_label: 'Pages',
      priority: 'high',
      evidence: null,
      reason: null,
      related_question_id: 'Q2',
      related_question_text: 'Which pages do you need?',
      downgraded: false,
      resolved_by_user: false,
    },
  ];

  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Share 2-3 reference websites?',
      reason: 'Clarifies modern styling',
      finding_ids: ['U1'],
      category: 'design_direction',
      priority: 'medium',
      answer: 'We are not sure yet',
      resolved: false,
      clarification_status: 'answer_received_unresolved',
    },
    {
      id: 'Q2',
      question: 'Which pages do you need?',
      reason: 'Defines page scope',
      finding_ids: ['M1'],
      category: 'pages',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
  ];

  const briefFields: BriefField[] = [
    {
      key: 'confirmed_features',
      label: 'Confirmed features',
      value: 'User registration; Password reset',
      is_confirmed: true,
      source_finding_ids: ['C1', 'C2'],
      asked_in_question_ids: [],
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
      key: 'pages',
      label: 'Pages or screens',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q2'],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'design_direction',
      label: 'Design direction',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q1'],
      client_hint: 'client said "modern"',
      edited_by_user: false,
    },
  ];

  const deliverables: DeliverableItem[] = [
    {
      id: 'D1',
      text: 'User registration',
      finding_id: 'C1',
      quote: regQuote,
      is_confirmed: true,
      completed: false,
    },
    // C2 intentionally has NO deliverable initially to test missing deliverable gap & brief-only coverage
  ];

  const analysis: AnalyzeResponse = {
    original_request: rawRequest,
    normalized_request: rawRequest,
    is_demo: false,
    mode_label: 'Live Gemini AI',
    warnings: [],
    confirmed,
    unclear,
    missing,
    vague_terms: [],
    questions,
    brief_fields: briefFields,
    deliverables,
    completeness: {
      resolved_count: 2,
      total_count: 9,
      explanation: 'Test',
      categories: [],
    },
    evidence_stats: { total_quotes: 4, verified_quotes: 4, downgraded_count: 0 },
  };

  return {
    analysis,
    unclear,
    missing,
    questions,
    briefFields,
    deliverables,
  };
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

describe('Requirement Traceability Engine, Integrity & Coverage', () => {
  it('creates stable, non-duplicate requirement IDs with verified evidence and proper status mapping', () => {
    const fx = makeTraceabilityFixture();
    const res1 = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
    });

    const ids1 = res1.records.map((r) => r.id);
    expect(ids1).toEqual(['REQ-C1', 'REQ-C2', 'REQ-C3', 'REQ-U1', 'REQ-M1']);
    expect(new Set(ids1).size).toBe(5);

    // Re-running after brief edits preserves exact same stable IDs
    const editedBrief = fx.briefFields.map((b) =>
      b.key === 'confirmed_features'
        ? { ...b, value: 'User registration; Password reset; Admin panel', edited_by_user: true }
        : b
    );
    const res2 = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: editedBrief,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
    });
    expect(res2.records.map((r) => r.id)).toEqual(ids1);

    // Verify statuses & evidence checks
    const byId = Object.fromEntries(res1.records.map((r) => [r.id, r]));
    expect(byId['REQ-C1'].status).toBe('Confirmed');
    expect(byId['REQ-C1'].evidenceStatus).toBe('verified');
    expect(byId['REQ-C1'].briefSectionKey).toBe('confirmed_features');
    expect(byId['REQ-C1'].deliverableIds).toEqual(['D1']);

    // U1 has unresolved note -> 'Unresolved'; M1 is awaiting_answer -> 'Needs Clarification'
    expect(byId['REQ-U1'].status).toBe('Unresolved');
    expect(byId['REQ-U1'].briefSectionLabel).toBe('Needs mapping');
    expect(byId['REQ-M1'].status).toBe('Needs Clarification');
    expect(byId['REQ-M1'].evidenceStatus).toBe('not_applicable');
  });

  it('never marks a requirement Confirmed if evidence fails verification and flags broken evidence', () => {
    const fx = makeTraceabilityFixture();
    // Tamper C1 with fabricated offsets not matching original_request
    fx.analysis.confirmed[0].evidence = {
      quote: 'user registration',
      start: 0,
      end: 17,
      verified: true,
      claim_supported: true,
    };

    const res = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
    });

    const c1 = res.records.find((r) => r.id === 'REQ-C1')!;
    expect(c1.evidenceStatus).toBe('unverified_or_broken');
    expect(c1.status).toBe('Needs Clarification');
    expect(
      res.gaps.some((g) => g.requirementId === 'REQ-C1' && g.gapType === 'broken_evidence')
    ).toBe(true);
  });

  it('updates requirement status and brief/deliverable links when clarification is confirmed including multi-question fields and downgraded items', () => {
    const fx = makeTraceabilityFixture();
    const confirmedQuestions: ClarificationQuestion[] = [
      {
        ...fx.questions[0],
        answer: 'Linear.app',
        resolved: true,
        clarification_status: 'decision_confirmed',
      },
      {
        ...fx.questions[1],
        answer: 'Home, Catalog, Checkout',
        resolved: true,
        clarification_status: 'decision_confirmed',
      },
      {
        id: 'Q3',
        question: 'Do you have logo?',
        reason: 'Branding',
        finding_ids: [],
        category: 'design_direction',
        priority: 'low',
        answer: 'Yes, SVG logo ready',
        resolved: true,
        clarification_status: 'decision_confirmed',
      },
    ];
    const updatedUnclear: Finding[] = [
      {
        ...fx.unclear[0],
        downgraded: true,
        evidence: {
          ...fx.unclear[0].evidence!,
          claim_supported: false,
        },
        resolved_by_user: true,
        user_answer: 'Linear.app',
      },
    ];
    const updatedMissing = fx.missing.map((m) =>
      m.id === 'M1'
        ? { ...m, resolved_by_user: true, user_answer: 'Home, Catalog, Checkout' }
        : m
    );
    const updatedBrief = fx.briefFields.map((b) => {
      if (b.key === 'pages') {
        return {
          ...b,
          value: 'Home, Catalog, Checkout',
          is_confirmed: true,
          answered_by_question_id: 'Q2',
        };
      }
      if (b.key === 'design_direction') {
        return {
          ...b,
          value: 'Q1: Linear.app; Q3: Yes, SVG logo ready',
          is_confirmed: true,
          answered_by_question_id: 'Q3',
          confirmed_question_answers: {
            Q1: 'Linear.app',
            Q3: 'Yes, SVG logo ready',
          },
        };
      }
      return b;
    });
    const updatedDeliverables = [
      ...fx.deliverables,
      {
        id: 'TBC-1',
        text: 'Number and names of pages: Home, Catalog, Checkout',
        finding_id: 'M1',
        quote: null,
        is_confirmed: true,
        completed: false,
      },
    ];

    const res = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: updatedUnclear,
      missingFindings: updatedMissing,
      questions: confirmedQuestions,
      briefFields: updatedBrief,
      deliverables: updatedDeliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
    });

    const m1 = res.records.find((r) => r.id === 'REQ-M1')!;
    expect(m1.status).toBe('Confirmed');
    expect(m1.briefSectionKey).toBe('pages');
    expect(m1.deliverableIds).toEqual(['TBC-1']);
    expect(m1.history.some((h) => h.event.includes('Clarification Q2'))).toBe(true);
    expect(updatedDeliverables[1].completed).toBe(false);

    // Multi-question brief mapping resolves U1 via `confirmed_question_answers` and does not emit false broken_evidence once clarified
    const u1 = res.records.find((r) => r.id === 'REQ-U1')!;
    expect(u1.status).toBe('Confirmed');
    expect(u1.briefSectionKey).toBe('design_direction');
    expect(u1.evidenceStatus).toBe('not_applicable');
    expect(
      res.gaps.some((g) => g.requirementId === 'REQ-U1' && g.gapType === 'broken_evidence')
    ).toBe(false);
  });

  it('calculates coverage buckets accurately and never reports 100% while unresolved or unlinked items exist', () => {
    const fx = makeTraceabilityFixture();
    const res = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
    });

    expect(res.coverage.confirmedCount).toBe(3);
    expect(res.coverage.bothBriefAndDeliverable).toBe(1);
    expect(res.coverage.briefOnly).toBe(2);
    expect(res.coverage.deliverableOnly).toBe(0);
    expect(res.coverage.neither).toBe(0);
    expect(res.coverage.fullyCoveredConfirmed).toBe(2);
    expect(res.coverage.confirmedMappingPercent).toBe(67);
    expect(res.coverage.overallScopeCoveragePercent).toBe(40);
    expect(res.coverage.overallScopeCoveragePercent).toBeLessThan(100);

    expect(
      res.gaps.some(
        (g) => g.requirementId === 'REQ-C2' && g.gapType === 'missing_deliverable'
      )
    ).toBe(true);
    expect(
      res.gaps.some(
        (g) => g.requirementId === 'REQ-C3' && g.gapType === 'missing_deliverable'
      )
    ).toBe(false);
  });

  it('integrates accepted scope changes across multiple rounds including superseding/removing prior accepted changes and isolating CR labels', () => {
    const fx = makeTraceabilityFixture();
    const followUp1 =
      'Add admin product management, move launch to August 15, 2027, remove password reset, maybe add dark mode, and drop user registration.';
    const addQuote = 'Add admin product management';
    const changeQuote = 'move launch to August 15, 2027';
    const removeQuote = 'remove password reset';
    const pendingQuote = 'drop user registration';
    const rejectedQuote = 'maybe add dark mode';

    const chAdded: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'added',
      title: 'Admin product management',
      description: 'Admin manages products.',
      category: 'features',
      category_label: 'Features',
      evidence: {
        quote: addQuote,
        start: followUp1.indexOf(addQuote),
        end: followUp1.indexOf(addQuote) + addQuote.length,
        verified: true,
      },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'New feature.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const chSupersede: DetectedScopeChange = {
      id: 'SC2',
      change_type: 'changed',
      title: 'Launch August 15, 2027',
      description: 'Updated launch date.',
      category: 'deadline',
      category_label: 'Deadline',
      evidence: {
        quote: changeQuote,
        start: followUp1.indexOf(changeQuote),
        end: followUp1.indexOf(changeQuote) + changeQuote.length,
        verified: true,
      },
      related_baseline_id: 'C3',
      related_baseline_title: 'Launch May 10, 2027',
      reason: 'Deadline moved.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const chRemove: DetectedScopeChange = {
      id: 'SC3',
      change_type: 'potential_removal',
      title: 'Remove: Password reset',
      description: 'Client asked to remove password reset.',
      category: 'features',
      category_label: 'Features',
      evidence: {
        quote: removeQuote,
        start: followUp1.indexOf(removeQuote),
        end: followUp1.indexOf(removeQuote) + removeQuote.length,
        verified: true,
      },
      related_baseline_id: 'C2',
      related_baseline_title: 'Password reset',
      reason: 'Explicit removal.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    const chRejected: DetectedScopeChange = {
      id: 'SC4',
      change_type: 'needs_review',
      title: 'Dark mode',
      description: 'Tentative.',
      category: 'design_direction',
      category_label: 'Design direction',
      evidence: {
        quote: rejectedQuote,
        start: followUp1.indexOf(rejectedQuote),
        end: followUp1.indexOf(rejectedQuote) + rejectedQuote.length,
        verified: true,
      },
      related_baseline_id: null,
      related_baseline_title: null,
      reason: 'Tentative.',
      needs_human_review: true,
      can_accept_as_confirmed: false,
    };

    const chPendingRemoval: DetectedScopeChange = {
      id: 'SC5',
      change_type: 'potential_removal',
      title: 'Remove: User registration',
      description: 'Unreviewed removal.',
      category: 'features',
      category_label: 'Features',
      evidence: {
        quote: pendingQuote,
        start: followUp1.indexOf(pendingQuote),
        end: followUp1.indexOf(pendingQuote) + pendingQuote.length,
        verified: true,
      },
      related_baseline_id: 'C1',
      related_baseline_title: 'User registration',
      reason: 'Pending.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };

    let accepted = appendAcceptedScopeChangeRecord([], chAdded, followUp1);
    accepted = appendAcceptedScopeChangeRecord(accepted, chSupersede, followUp1);
    accepted = appendAcceptedScopeChangeRecord(accepted, chRemove, followUp1);

    // Build CR-v1 containing only Round 1 accepted changes
    const sessionRound1: ScopeChangeSessionState = {
      newMessage: followUp1,
      result: {
        new_message: followUp1,
        normalized_message: followUp1,
        baseline_count: 3,
        changes: [chAdded, chSupersede, chRemove, chRejected, chPendingRemoval],
        unchanged_matches: [],
        summary: '5 items.',
        warnings: [],
      },
      reviewDecisions: {
        SC1: 'accepted',
        SC2: 'accepted',
        SC3: 'accepted',
        SC4: 'rejected',
        SC5: 'pending',
      },
      supersededBaselineIds: ['C3', 'C2'],
      acceptedChanges: accepted,
      lastComparedAt: '2026-12-14T10:00:00.000Z',
    };
    const crDoc1 = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: sessionRound1,
      assessment: createEmptyImpactAssessment('Store'),
      approvalState: createInitialApprovalState(),
    });
    const { revisions: crRevs } = appendChangeRequestRevision({
      existing: [],
      document: crDoc1,
      assessment: createEmptyImpactAssessment('Store'),
    });

    // Round 2: client replaces Admin product management (baseline ID BF-confirmed_features-2) with Analytics dashboard (SC1!)
    const followUp2 = 'Replace Admin product management with Analytics dashboard.';
    const replaceQuote = 'Replace Admin product management with Analytics dashboard';
    const chReplaceAcc1: DetectedScopeChange = {
      id: 'SC1',
      change_type: 'changed',
      title: 'Analytics dashboard',
      description: 'Replace Admin product management with Analytics dashboard.',
      category: 'features',
      category_label: 'Features',
      evidence: {
        quote: replaceQuote,
        start: followUp2.indexOf(replaceQuote),
        end: followUp2.indexOf(replaceQuote) + replaceQuote.length,
        verified: true,
      },
      related_baseline_id: 'BF-confirmed_features-2',
      related_baseline_title: 'Admin product management',
      reason: 'Updates earlier accepted feature.',
      needs_human_review: true,
      can_accept_as_confirmed: true,
    };
    accepted = appendAcceptedScopeChangeRecord(accepted, chReplaceAcc1, followUp2);

    const scopeSession: ScopeChangeSessionState = {
      ...sessionRound1,
      newMessage: followUp2,
      acceptedChanges: accepted,
    };

    const res = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: [
        ...fx.deliverables,
        {
          id: 'D-scope-4',
          text: 'Analytics dashboard',
          finding_id: null,
          quote: replaceQuote,
          is_confirmed: true,
          completed: false,
        },
      ],
      scopeSession,
      versions: [],
      changeRequestVersions: crRevs,
    });

    const byId = Object.fromEntries(res.records.map((r) => [r.id, r]));

    // Pending removal (SC5) & Rejected (SC4) MUST NOT alter baseline C1 or enter traceability
    expect(byId['REQ-C1'].status).toBe('Confirmed');
    expect(res.records.some((r) => r.title === 'Dark mode')).toBe(false);

    // Accepted removal (SC3) marks C2 Removed while preserving original evidence
    expect(byId['REQ-C2'].status).toBe('Removed');
    expect(byId['REQ-C2'].evidenceQuote).toBe('password reset');
    expect(byId['REQ-C2'].relevantVersionLabels).toContain('CR-v1');

    // Accepted change (SC2) marks C3 Superseded and creates REQ-ACC-2 Confirmed
    expect(byId['REQ-C3'].status).toBe('Superseded');
    expect(byId['REQ-C3'].evidenceQuote).toBe('launch May 10, 2027');
    expect(byId['REQ-C3'].relevantVersionLabels).toContain('CR-v1');
    expect(byId['REQ-ACC-2'].status).toBe('Confirmed');
    expect(byId['REQ-ACC-2'].supersedesRequirementId).toBe('REQ-C3');
    expect(byId['REQ-ACC-2'].evidenceQuote).toBe(changeQuote);
    expect(byId['REQ-ACC-2'].relevantVersionLabels).toContain('CR-v1');

    // Round 2 replacement (SC1 -> ACC-4) supersedes ACC-1 while retaining ACC-1's identity & CR-v1 label,
    // and ACC-4 does NOT falsely inherit CR-v1 just because both had change.id === 'SC1'
    expect(byId['REQ-ACC-1'].status).toBe('Superseded');
    expect(byId['REQ-ACC-1'].supersededByChangeId).toBe('ACC-4');
    expect(byId['REQ-ACC-1'].relevantVersionLabels).toEqual(['CR-v1']);

    expect(byId['REQ-ACC-4'].status).toBe('Confirmed');
    expect(byId['REQ-ACC-4'].supersedesRequirementId).toBe('REQ-ACC-1');
    expect(byId['REQ-ACC-4'].deliverableIds).toEqual(['D-scope-4']);
    expect(byId['REQ-ACC-4'].relevantVersionLabels).toEqual([]);
  });

  it('safely handles invalid/deleted brief & deliverable override references and filters search/status cleanly', () => {
    const fx = makeTraceabilityFixture();
    const invalidOverrides = {
      overrides: {
        'REQ-C1': {
          briefSectionKey: 'non_existent_brief_field',
          deliverableIds: ['D-deleted-999', 'D1'],
          reviewState: 'reviewed' as const,
          reviewNote: 'Checked manually.',
        },
      },
    };

    const res = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: [],
      traceabilityState: invalidOverrides,
    });

    const c1 = res.records.find((r) => r.id === 'REQ-C1')!;
    // Stale deliverable D-deleted-999 pruned; valid D1 preserved; invalid briefSectionKey falls back safely
    expect(c1.deliverableIds).toEqual(['D1']);
    expect(c1.briefSectionKey).toBe('confirmed_features');
    expect(c1.reviewState).toBe('reviewed');

    expect(filterTraceabilityRecords(res.records, 'registration', 'All').map((r) => r.id)).toEqual([
      'REQ-C1',
    ]);
    expect(filterTraceabilityRecords(res.records, '', 'Unresolved').map((r) => r.id)).toEqual([
      'REQ-U1',
    ]);
    expect(filterTraceabilityRecords(res.records, 'nonexistent', 'All')).toEqual([]);
  });
});

describe('Requirement Traceability Persistence, Backward Compatibility, Version Restore & UI', () => {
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

  it('persists traceability overrides across browser refresh, preserves backward compatibility, and isolates Demo Mode', () => {
    const fx = makeTraceabilityFixture();
    const traceV1 = createEmptyTraceabilityState();
    const v1 = recordMeaningfulVersion([], {
      projectId: 'proj_trace_1',
      summary: 'Initial verified extraction',
      resolvedCount: 2,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      impactAssessment: createEmptyImpactAssessment(),
      traceabilityState: traceV1,
    });

    const traceV2 = updateRequirementOverride(traceV1, 'REQ-C2', {
      deliverableIds: ['D1'],
      reviewState: 'reviewed',
      reviewNote: 'Covered under auth deliverable',
    });

    const v2 = recordMeaningfulVersion(v1.versions, {
      projectId: 'proj_trace_1',
      summary: 'Updated traceability for REQ-C2',
      resolvedCount: 2,
      totalCount: 9,
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      impactAssessment: createEmptyImpactAssessment(),
      traceabilityState: traceV2,
    });

    expect(v2.created).toBe(true);
    expect(v2.versions[1].changedFields).toEqual(
      expect.arrayContaining([
        {
          label: 'Requirement traceability mappings & reviews',
          before: '0 customized requirement(s)',
          after: '1 customized requirement(s)',
        },
      ])
    );

    // Record a separate Change Request revision and Approval History event
    let approvalState = createInitialApprovalState();
    let approvalHistory: ApprovalHistoryEntry[] = [];
    const doc = buildChangeRequestDocument({
      analysis: fx.analysis,
      questions: fx.questions,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      assessment: createEmptyImpactAssessment(),
      approvalState,
    });
    const cr = appendChangeRequestRevision({
      existing: [],
      document: doc,
      assessment: createEmptyImpactAssessment(),
    });
    const t1 = transitionApprovalStatus({
      currentState: approvalState,
      nextStatus: 'awaiting_client_approval',
      acceptedChangesCount: 1,
      activeRevision: cr.created,
      existingHistory: approvalHistory,
    });
    expect(t1.ok).toBe(true);
    approvalState = t1.nextApprovalState!;
    approvalHistory = appendApprovalHistory(approvalHistory, t1.historyEntry!);

    // Persist active workspace & reload
    const snap: ActiveWorkspaceSnapshot = {
      schemaVersion: 1,
      projectId: 'proj_trace_1',
      savedAt: new Date().toISOString(),
      view: 'workspace',
      activeTab: 'traceability',
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      answerDrafts: {},
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      versions: v2.versions,
      hasUnsavedChanges: true,
      scopeSession: createEmptyScopeSession(),
      impactAssessment: createEmptyImpactAssessment(),
      approvalState,
      changeRequestVersions: cr.revisions,
      approvalHistory,
      traceabilityState: traceV2,
    };
    expect(saveActiveWorkspace(snap).ok).toBe(true);
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeTruthy();

    const reloaded = loadActiveWorkspace();
    expect(reloaded.ok).toBe(true);
    expect(reloaded.data?.activeTab).toBe('traceability');
    expect(reloaded.data?.traceabilityState?.overrides['REQ-C2']?.reviewState).toBe(
      'reviewed'
    );

    // Restoring v1 restores v1 traceabilityState (empty overrides) without touching approvalHistory/CR revisions
    expect(v2.versions[0].traceabilityState?.overrides).toEqual({});
    expect(reloaded.data?.approvalHistory).toHaveLength(1);
    expect(reloaded.data?.changeRequestVersions).toHaveLength(1);

    // Backward compatibility: older saved draft missing `traceabilityState` loads cleanly
    const legacyDraft: SavedDraft = {
      projectId: 'proj_legacy',
      savedAt: new Date().toISOString(),
      step: 'review',
      reviewTab: 'brief',
      requestText: fx.analysis.original_request,
      analysis: fx.analysis,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      versions: [],
    };
    expect(saveNamedDraft(legacyDraft).ok).toBe(true);
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeTruthy();
    const loadedLegacy = loadNamedDraft();
    expect(loadedLegacy.ok).toBe(true);
    expect(loadedLegacy.data?.traceabilityState).toEqual({ overrides: {} });

    // Demo Mode isolation: TraceabilityPanel only renders Demo notice when isDemo=true
    const traceRes = buildTraceabilityAnalysis({
      analysis: fx.analysis,
      unclearFindings: fx.unclear,
      missingFindings: fx.missing,
      questions: fx.questions,
      briefFields: fx.briefFields,
      deliverables: fx.deliverables,
      scopeSession: createEmptyScopeSession(),
      versions: v2.versions,
      traceabilityState: traceV2,
    });

    const headerHtml = renderToStaticMarkup(
      createElement(WorkspaceHeader, {
        analysis: fx.analysis,
        activeTab: 'traceability',
        confirmedCount: 3,
        unclearCount: 1,
        missingCount: 1,
        questionCount: 2,
        openQuestionCount: 2,
        resolvedCategoryCount: 2,
        traceabilityGapCount: traceRes.gaps.length,
        hasUnsavedChanges: false,
        savedDraftAt: null,
        onGoHome: () => {},
        onNewAnalysis: () => {},
        onSaveDraft: () => {},
        onSelectTab: () => {},
      })
    );
    expect(headerHtml).toContain('id="tab-traceability"');
    expect(headerHtml).toContain('Requirement Traceability');

    const liveHtml = renderToStaticMarkup(
      createElement(TraceabilityPanel, {
        traceability: traceRes,
        briefFields: fx.briefFields,
        deliverables: fx.deliverables,
        isDemo: false,
        onUpdateOverride: () => {},
        onResetOverride: () => {},
        onGoToQuestions: () => {},
        onGoToBrief: () => {},
        onGoToScopeChanges: () => {},
      })
    );
    expect(liveHtml).not.toContain('Demo mode active');
    expect(liveHtml).toContain('REQ-C1');
    expect(liveHtml).toContain('User registration');
    expect(liveHtml).toContain('Coverage summary');
    expect(liveHtml).toContain('Traceability gaps');

    const demoHtml = renderToStaticMarkup(
      createElement(TraceabilityPanel, {
        traceability: traceRes,
        briefFields: fx.briefFields,
        deliverables: fx.deliverables,
        isDemo: true,
        onUpdateOverride: () => {},
        onResetOverride: () => {},
        onGoToQuestions: () => {},
        onGoToBrief: () => {},
        onGoToScopeChanges: () => {},
      })
    );
    expect(demoHtml).toContain('Demo mode active');
  });
});