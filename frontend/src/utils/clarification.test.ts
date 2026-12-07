import { describe, expect, it } from 'vitest';
import type {
  AnalyzeResponse,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  Finding,
} from '../types/analysis';
import {
  applyQuestionAnswer,
  classifyClarificationAnswer,
  computeLiveCompleteness,
  reopenQuestionState,
  type WorkflowSyncInput,
} from './clarification';

function makeSampleState(): WorkflowSyncInput {
  const unclearFindings: Finding[] = [
    {
      id: 'U1',
      status: 'unclear',
      title: 'Visual style',
      description: 'Subjective style',
      category: 'design_direction',
      category_label: 'Design direction',
      priority: 'medium',
      evidence: { quote: 'modern', start: 10, end: 16, verified: true },
      reason: 'modern is vague',
      related_question_id: 'Q3',
      related_question_text: 'Share 2-3 reference sites?',
      downgraded: false,
      resolved_by_user: false,
    },
  ];

  const missingFindings: Finding[] = [
    {
      id: 'M1',
      status: 'missing',
      title: 'Number and names of pages or screens',
      description: 'No page list stated',
      category: 'pages',
      category_label: 'Pages',
      priority: 'high',
      evidence: null,
      reason: null,
      related_question_id: 'Q1',
      related_question_text: 'Which pages do you need?',
      downgraded: false,
      resolved_by_user: false,
    },
    {
      id: 'M2',
      status: 'missing',
      title: 'Target launch date',
      description: 'No date stated',
      category: 'deadline',
      category_label: 'Deadline',
      priority: 'high',
      evidence: null,
      reason: null,
      related_question_id: 'Q2',
      related_question_text: 'What is your target launch date?',
      downgraded: false,
      resolved_by_user: false,
    },
    {
      id: 'M3',
      status: 'missing',
      title: 'Logo and brand guidelines',
      description: 'Brand assets unstated',
      category: 'design_direction',
      category_label: 'Design direction',
      priority: 'low',
      evidence: null,
      reason: null,
      related_question_id: 'Q4',
      related_question_text: 'Do you already have logo and brand colors?',
      downgraded: false,
      resolved_by_user: false,
    },
  ];

  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Which pages do you need?',
      reason: 'Defines page scope',
      finding_ids: ['M1'],
      category: 'pages',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
    {
      id: 'Q2',
      question: 'What is your target launch date?',
      reason: 'Defines timeline',
      finding_ids: ['M2'],
      category: 'deadline',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
    {
      id: 'Q3',
      question: 'Share 2-3 reference sites?',
      reason: 'Clarifies modern look',
      finding_ids: ['U1'],
      category: 'design_direction',
      priority: 'medium',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
    {
      id: 'Q4',
      question: 'Do you already have logo and brand colors?',
      reason: 'Clarifies branding scope',
      finding_ids: ['M3'],
      category: 'design_direction',
      priority: 'low',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
    },
  ];

  const briefFields: BriefField[] = [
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
    {
      key: 'deadline_constraints',
      label: 'Deadline and constraints',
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
      asked_in_question_ids: ['Q3', 'Q4'],
      client_hint: 'client said "modern"',
      edited_by_user: false,
    },
    {
      key: 'unresolved_decisions',
      label: 'Unresolved decisions',
      value: 'Pages, Design direction, Deadline',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q1', 'Q2', 'Q3', 'Q4'],
      client_hint: '4 open clarification question(s)',
      edited_by_user: false,
    },
  ];

  const deliverables: DeliverableItem[] = [
    {
      id: 'TBC-1',
      text: 'Number and names of pages or screens',
      finding_id: 'M1',
      quote: null,
      is_confirmed: false,
      completed: false,
    },
  ];

  const analysis: AnalyzeResponse = {
    original_request: 'Need a modern website',
    normalized_request: 'Need a modern website',
    is_demo: false,
    mode_label: 'Test',
    warnings: [],
    confirmed: [],
    unclear: unclearFindings,
    missing: missingFindings,
    vague_terms: [],
    questions,
    brief_fields: briefFields,
    deliverables,
    completeness: {
      resolved_count: 0,
      total_count: 3,
      explanation: 'Test completeness',
      categories: [
        { category: 'pages', label: 'Pages', resolved: false, finding_ids: ['M1'], question_ids: ['Q1'] },
        { category: 'deadline', label: 'Deadline', resolved: false, finding_ids: ['M2'], question_ids: ['Q2'] },
        { category: 'design_direction', label: 'Design direction', resolved: false, finding_ids: ['U1', 'M3'], question_ids: ['Q3', 'Q4'] },
      ],
    },
    evidence_stats: { total_quotes: 1, verified_quotes: 1, downgraded_count: 0 },
  };

  return {
    analysis,
    unclearFindings,
    missingFindings,
    questions,
    briefFields,
    deliverables,
  };
}

describe('Clarification answer evaluation & brief protection', () => {
  it('blocks "We haven\'t decided yet" from confirming finding or updating brief', () => {
    const state = makeSampleState();
    const evalRes = classifyClarificationAnswer(
      state.questions[0],
      "We haven't decided yet."
    );
    expect(evalRes.status).toBe('answer_received_unresolved');
    expect(evalRes.canConfirm).toBe(false);

    const next = applyQuestionAnswer(state, 'Q1', "We haven't decided yet.", 'confirm');
    const q1 = next.questions.find((q) => q.id === 'Q1')!;
    const m1 = next.missingFindings.find((f) => f.id === 'M1')!;
    const pagesField = next.briefFields.find((f) => f.key === 'pages')!;

    expect(q1.clarification_status).toBe('answer_received_unresolved');
    expect(q1.resolved).toBe(false);
    expect(m1.resolved_by_user).toBe(false);
    expect(pagesField.value).toBe('To be confirmed');
    expect(pagesField.is_confirmed).toBe(false);
    expect(next.deliverables[0].is_confirmed).toBe(false);
  });

  it('flags ambiguous answers like "ASAP" or "a few pages" as needs_clarification', () => {
    const state = makeSampleState();

    const deadlineEval = classifyClarificationAnswer(state.questions[1], 'ASAP');
    expect(deadlineEval.status).toBe('needs_clarification');
    expect(deadlineEval.canConfirm).toBe(false);

    const nextDeadline = applyQuestionAnswer(state, 'Q2', 'ASAP', 'confirm');
    expect(nextDeadline.questions[1].resolved).toBe(false);
    expect(nextDeadline.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'To be confirmed'
    );

    const pagesEval = classifyClarificationAnswer(state.questions[0], 'maybe a few pages');
    expect(pagesEval.status).toBe('needs_clarification');
    expect(pagesEval.canConfirm).toBe(false);
  });

  it('rejects irrelevant or generic non-answers such as "ok" or non-date text for deadline', () => {
    const state = makeSampleState();

    expect(classifyClarificationAnswer(state.questions[0], 'ok').canConfirm).toBe(false);
    expect(classifyClarificationAnswer(state.questions[1], 'blue theme').canConfirm).toBe(false);
    expect(classifyClarificationAnswer(state.questions[0], '5').canConfirm).toBe(false);
  });

  it('confirms definitive answers and updates only the linked finding & brief field', () => {
    const state = makeSampleState();
    const next = applyQuestionAnswer(
      state,
      'Q1',
      'Home, Services, Pricing, Contact',
      'confirm'
    );

    const q1 = next.questions.find((q) => q.id === 'Q1')!;
    const m1 = next.missingFindings.find((f) => f.id === 'M1')!;
    const m2 = next.missingFindings.find((f) => f.id === 'M2')!;

    expect(q1.clarification_status).toBe('decision_confirmed');
    expect(q1.resolved).toBe(true);
    expect(m1.resolved_by_user).toBe(true);
    expect(m2.resolved_by_user).toBe(false);

    expect(next.briefFields.find((f) => f.key === 'pages')?.value).toBe(
      'Home, Services, Pricing, Contact'
    );
    expect(next.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'To be confirmed'
    );
    expect(next.deliverables[0].is_confirmed).toBe(true);
    expect(next.deliverables[0].completed).toBe(false);
  });

  it('does not mark a multi-question category settled when only one question is confirmed', () => {
    const state = makeSampleState();
    const next = applyQuestionAnswer(
      state,
      'Q3',
      'Stripe.com and Linear.app for minimal typography',
      'confirm'
    );

    const comp = computeLiveCompleteness(
      state.analysis,
      next.unclearFindings,
      next.missingFindings,
      next.questions
    );
    const designCat = comp.categories.find((c) => c.category === 'design_direction')!;
    expect(designCat.resolved).toBe(false);
    expect(next.missingFindings.find((f) => f.id === 'M3')?.resolved_by_user).toBe(false);
  });

  it('cleanly updates or revokes an earlier confirmed answer when changed or reopened', () => {
    const state = makeSampleState();
    const step1 = applyQuestionAnswer(state, 'Q2', 'July 15, 2026', 'confirm');
    expect(step1.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'July 15, 2026'
    );

    const step2 = applyQuestionAnswer(
      { ...state, ...step1 },
      'Q2',
      'August 10, 2026',
      'confirm'
    );
    expect(step2.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'August 10, 2026'
    );

    const step3 = applyQuestionAnswer(
      { ...state, ...step2 },
      'Q2',
      'Not sure yet',
      'confirm'
    );
    expect(step3.questions.find((q) => q.id === 'Q2')?.resolved).toBe(false);
    expect(step3.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'To be confirmed'
    );

    const step4 = applyQuestionAnswer(state, 'Q2', 'September 1, 2026', 'confirm');
    const reopened = reopenQuestionState({ ...state, ...step4 }, 'Q2');
    expect(reopened.questions.find((q) => q.id === 'Q2')?.resolved).toBe(false);
    expect(reopened.briefFields.find((f) => f.key === 'deadline_constraints')?.value).toBe(
      'To be confirmed'
    );
  });
});