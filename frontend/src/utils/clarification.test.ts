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
  createFollowUpQuestion,
  extractCapabilityPolarities,
  reopenQuestionState,
  type WorkflowSyncInput,
} from './clarification';

function makeSampleState(): WorkflowSyncInput {
  const confirmedFindings: Finding[] = [
    {
      id: 'C1',
      status: 'confirmed',
      title: 'No online payment',
      description: 'Client excluded online payment.',
      category: 'constraints',
      category_label: 'Constraints',
      priority: 'high',
      evidence: { quote: 'no online payment', start: 0, end: 17, verified: true },
      reason: null,
      related_question_id: null,
      related_question_text: null,
      downgraded: false,
      resolved_by_user: false,
    },
  ];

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
    {
      id: 'M4',
      status: 'missing',
      title: 'Content ownership and delivery',
      description: 'Copy and delivery date unstated',
      category: 'content',
      category_label: 'Content',
      priority: 'medium',
      evidence: null,
      reason: null,
      related_question_id: 'Q5',
      related_question_text: 'Who will provide the content, and when will it be delivered?',
      downgraded: false,
      resolved_by_user: false,
    },
  ];

  const questions: ClarificationQuestion[] = [
    {
      id: 'Q1',
      question: 'Which specific pages do you need? Please list them.',
      reason: 'Defines page scope',
      finding_ids: ['M1'],
      category: 'pages',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
      history: [],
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
      history: [],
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
      history: [],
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
      history: [],
    },
    {
      id: 'Q5',
      question: 'Who will provide the content, and when will it be delivered?',
      reason: 'Defines content delivery',
      finding_ids: ['M4'],
      category: 'content',
      priority: 'medium',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
      history: [],
    },
    {
      id: 'Q6',
      question: 'How should payment work for bookings?',
      reason: 'Defines checkout flow',
      finding_ids: [],
      category: 'features',
      priority: 'high',
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
      history: [],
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
      label: 'Deadline and timeline',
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
      key: 'content',
      label: 'Content & assets',
      value: 'To be confirmed',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q5'],
      client_hint: null,
      edited_by_user: false,
    },
    {
      key: 'unresolved_decisions',
      label: 'Unresolved decisions',
      value: 'Pages, Content, Design direction, Deadline',
      is_confirmed: false,
      source_finding_ids: [],
      asked_in_question_ids: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
      client_hint: '5 open clarification question(s)',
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
    original_request: 'Need a modern website with no online payment',
    normalized_request: 'Need a modern website with no online payment',
    is_demo: false,
    mode_label: 'Test',
    warnings: [],
    confirmed: confirmedFindings,
    unclear: unclearFindings,
    missing: missingFindings,
    vague_terms: [],
    questions,
    brief_fields: briefFields,
    deliverables,
    completeness: {
      resolved_count: 1,
      total_count: 5,
      explanation: 'Test completeness',
      categories: [
        { category: 'constraints', label: 'Constraints', resolved: true, finding_ids: ['C1'], question_ids: [] },
        { category: 'pages', label: 'Pages', resolved: false, finding_ids: ['M1'], question_ids: ['Q1'] },
        { category: 'deadline', label: 'Deadline', resolved: false, finding_ids: ['M2'], question_ids: ['Q2'] },
        { category: 'design_direction', label: 'Design direction', resolved: false, finding_ids: ['U1', 'M3'], question_ids: ['Q3', 'Q4'] },
        { category: 'content', label: 'Content', resolved: false, finding_ids: ['M4'], question_ids: ['Q5'] },
      ],
    },
    evidence_stats: { total_quotes: 2, verified_quotes: 2, downgraded_count: 0 },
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

  it('rejects irrelevant or generic non-answers and invalid calendar dates for deadlines', () => {
    const state = makeSampleState();

    expect(classifyClarificationAnswer(state.questions[0], 'ok').canConfirm).toBe(false);
    expect(classifyClarificationAnswer(state.questions[1], 'blue theme').canConfirm).toBe(false);
    expect(classifyClarificationAnswer(state.questions[0], '5').canConfirm).toBe(false);

    for (const invalidDate of [
      'February 30, 2027',
      '2027-02-29',
      'April 31, 2027',
      '02/30/2027',
      '2027-13-01',
    ]) {
      const res = classifyClarificationAnswer(state.questions[1], invalidDate);
      expect(res.canConfirm).toBe(false);
      expect(res.status).toBe('needs_clarification');
      expect(res.reason).toContain('Invalid calendar date');
    }

    // Valid leap-year date and valid timeframe still confirm cleanly
    expect(classifyClarificationAnswer(state.questions[1], 'February 29, 2028').canConfirm).toBe(
      true
    );
    expect(classifyClarificationAnswer(state.questions[1], 'within 6 weeks').canConfirm).toBe(true);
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

  it('handles clause-level negation across all compound examples without false contradictions', () => {
    const p1 = extractCapabilityPolarities(
      'Online payment is required, but recurring billing should not be included.'
    );
    expect(p1['online payment']).toBe(true);
    expect(p1['recurring billing']).toBe(false);

    const p2 = extractCapabilityPolarities('Payment is required, login is not.');
    expect(p2['online payment']).toBe(true);
    expect(p2['user login/accounts']).toBe(false);

    const p3 = extractCapabilityPolarities('Login is required, but admin access is not.');
    expect(p3['user login/accounts']).toBe(true);
    expect(p3['admin access/dashboard']).toBe(false);

    const p4 = extractCapabilityPolarities('No online payment, but delivery is required.');
    expect(p4['online payment']).toBe(false);
    expect(p4['delivery/shipping']).toBe(true);

    const p5 = extractCapabilityPolarities('We need payment, not recurring subscriptions.');
    expect(p5['online payment']).toBe(true);
    expect(p5['recurring billing']).toBe(false);

    const state = makeSampleState();
    const res4 = classifyClarificationAnswer(
      state.questions[5],
      'No online payment, but delivery is required.',
      { confirmedItems: ['Delivery required', 'No online payment'] }
    );
    expect(res4.isContradictory).toBe(false);
    expect(res4.canConfirm).toBe(true);

    const realConflict = classifyClarificationAnswer(
      state.questions[5],
      'Online payment is required via Stripe, login is not.',
      { confirmedItems: ['No online payment'] }
    );
    expect(realConflict.isContradictory).toBe(true);
    expect(realConflict.canConfirm).toBe(false);
  });

  it('promotes parent question, finding, brief, and category only when follow-up resolves all parts', () => {
    const state = makeSampleState();

    const r1 = applyQuestionAnswer(
      state,
      'Q5',
      'We will provide the content.',
      'confirm'
    );
    const q5Partial = r1.questions.find((q) => q.id === 'Q5')!;
    expect(q5Partial.resolved).toBe(false);
    expect(q5Partial.is_incomplete).toBe(true);
    expect(q5Partial.follow_up_question).toContain('delivery date');

    const created = createFollowUpQuestion(
      r1.questions,
      'Q5',
      q5Partial.follow_up_question!,
      ['delivery date'],
      'We will provide the content.'
    );
    expect(created.createdQuestion?.id).toBe('Q5-F1');
    expect(created.createdQuestion?.parent_question_id).toBe('Q5');

    const r2 = applyQuestionAnswer(
      { ...state, ...r1, questions: created.questions },
      'Q5-F1',
      'Delivered by July 15, 2027',
      'confirm'
    );

    const q5Child = r2.questions.find((q) => q.id === 'Q5-F1')!;
    const q5Parent = r2.questions.find((q) => q.id === 'Q5')!;
    const m4Finding = r2.missingFindings.find((f) => f.id === 'M4')!;

    expect(q5Child.resolved).toBe(true);
    expect(q5Parent.resolved).toBe(true);
    expect(q5Parent.clarification_status).toBe('decision_confirmed');
    expect(q5Parent.answer).toContain('We will provide the content.');
    expect(q5Parent.answer).toContain('July 15, 2027');
    expect(m4Finding.resolved_by_user).toBe(true);
    expect(r2.briefFields.find((f) => f.key === 'content')?.value).toContain(
      'July 15, 2027'
    );

    const comp = computeLiveCompleteness(
      state.analysis,
      r2.unclearFindings,
      r2.missingFindings,
      r2.questions
    );
    expect(comp.categories.find((c) => c.category === 'content')?.resolved).toBe(true);

    const r3 = reopenQuestionState({ ...state, ...r2 }, 'Q5-F1');
    expect(r3.questions.find((q) => q.id === 'Q5-F1')?.resolved).toBe(false);
    expect(r3.questions.find((q) => q.id === 'Q5')?.resolved).toBe(false);
    expect(r3.briefFields.find((f) => f.key === 'content')?.value).toBe('To be confirmed');
  });

  it('never reuses deleted follow-up IDs and blocks duplicate follow-up questions', () => {
    const state = makeSampleState();

    const f1 = createFollowUpQuestion(state.questions, 'Q5', 'Follow-up A', ['delivery date']);
    expect(f1.createdQuestion?.id).toBe('Q5-F1');

    const dup = createFollowUpQuestion(f1.questions, 'Q5', 'Follow-up A', ['delivery date']);
    expect(dup.createdQuestion).toBeNull();

    const f2 = createFollowUpQuestion(f1.questions, 'Q5', 'Follow-up B', ['file formats']);
    expect(f2.createdQuestion?.id).toBe('Q5-F2');

    const afterDelete = f2.questions.filter((q) => q.id !== 'Q5-F1');
    const f3 = createFollowUpQuestion(afterDelete, 'Q5', 'Follow-up C', ['copy author']);
    expect(f3.createdQuestion?.id).toBe('Q5-F3');
  });
});