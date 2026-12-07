import type {
  AnalyzeResponse,
  BriefField,
  CategoryCompleteness,
  ClarificationQuestion,
  ClarificationStatus,
  DeliverableItem,
  Finding,
} from '../types/analysis';

export interface AnswerEvaluation {
  status: ClarificationStatus;
  canConfirm: boolean;
  reason: string | null;
}

const UNDECIDED_PATTERN =
  /\b(haven't decided|have not decided|not decided|undecided|not sure|unsure|don't know|do not know|dont know|no idea|tbd|to be confirmed|to be determined|pending|ask later|check with|will let you know|not yet|still thinking|need to check|we'll see|we will see|not finalized|unsettled)\b/i;

const VAGUE_OR_TENTATIVE_PATTERN =
  /\b(asap|soon|quickly|modern|simple|clean|user-friendly|user friendly|professional|intuitive|fast|easy|scalable|seamless|maybe|probably|possibly|perhaps|around|approximately|roughly|a few|several|some|eventually|flexible|whatever works|up to you|anything works)\b/i;

const GENERIC_NON_ANSWER_PATTERN =
  /^(ok|okay|sure|thanks|thank you|noted|got it|cool|fine|alright|yes|yeah|yep|no|nope|hi|hello|test|asdf|none|n\/a|\?+|!+|\.+|-+)$/i;

const TEMPORAL_CONCRETE_PATTERN =
  /(\b\d{1,4}\b|\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|q[1-4]\s*20\d{2})\b)/i;

export function getQuestionStatus(q: ClarificationQuestion): ClarificationStatus {
  if (q.clarification_status) return q.clarification_status;
  if (q.resolved && q.answer.trim()) return 'decision_confirmed';
  if (q.answer.trim()) return 'answer_received_unresolved';
  return 'awaiting_answer';
}

export function classifyClarificationAnswer(
  question: ClarificationQuestion,
  rawAnswer: string
): AnswerEvaluation {
  const trimmed = rawAnswer.trim();

  if (!trimmed) {
    return {
      status: 'awaiting_answer',
      canConfirm: false,
      reason: 'Enter the client’s response before saving or confirming.',
    };
  }

  if (UNDECIDED_PATTERN.test(trimmed)) {
    return {
      status: 'answer_received_unresolved',
      canConfirm: false,
      reason:
        'This response indicates the decision is still unsettled. Save it as an unresolved note—it will remain "To be confirmed" in the brief.',
    };
  }

  if (GENERIC_NON_ANSWER_PATTERN.test(trimmed) || trimmed.length < 2) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      reason:
        'This reply is too generic or incomplete to confirm a requirement. Add concrete details or save it as an unresolved note.',
    };
  }

  if (VAGUE_OR_TENTATIVE_PATTERN.test(trimmed)) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      reason:
        'This response uses tentative or vague wording (e.g. "ASAP", "maybe", "modern", "a few"). Clarify concrete details before confirming.',
    };
  }

  if (
    question.category === 'deadline' &&
    !TEMPORAL_CONCRETE_PATTERN.test(trimmed)
  ) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      reason:
        'Deadline answers must state a specific calendar date, timeframe, or milestone date (for example "July 15, 2026" or "within 6 weeks").',
    };
  }

  if (
    question.category === 'pages' &&
    /^\$?\d[\d,.]*$/.test(trimmed)
  ) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      reason:
        'Please name the required pages or screens (for example "Home, Services, Pricing, Contact").',
    };
  }

  return {
    status: 'decision_confirmed',
    canConfirm: true,
    reason: null,
  };
}

export interface WorkflowSyncInput {
  analysis: AnalyzeResponse;
  unclearFindings: Finding[];
  missingFindings: Finding[];
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
}

export interface WorkflowSyncResult {
  unclearFindings: Finding[];
  missingFindings: Finding[];
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
}

export function computeLiveCompleteness(
  analysis: AnalyzeResponse,
  unclearFindings: Finding[],
  missingFindings: Finding[],
  questions: ClarificationQuestion[]
): { categories: CategoryCompleteness[]; resolvedCount: number } {
  const categories: CategoryCompleteness[] = analysis.completeness.categories.map(
    (cat) => {
      const catConfirmed = analysis.confirmed.filter(
        (f) => f.category === cat.category
      );
      const catUnclear = unclearFindings.filter(
        (f) => f.category === cat.category
      );
      const catMissing = missingFindings.filter(
        (f) => f.category === cat.category
      );
      const catQuestions = questions.filter((q) => q.category === cat.category);

      const allUnclearResolved = catUnclear.every((f) => f.resolved_by_user);
      const allMissingResolved = catMissing.every((f) => f.resolved_by_user);
      const allQuestionsConfirmed = catQuestions.every(
        (q) => getQuestionStatus(q) === 'decision_confirmed'
      );
      const hasAnySettled =
        catConfirmed.length > 0 ||
        catUnclear.some((f) => f.resolved_by_user) ||
        catMissing.some((f) => f.resolved_by_user) ||
        catQuestions.some((q) => getQuestionStatus(q) === 'decision_confirmed');

      const resolved =
        hasAnySettled &&
        allUnclearResolved &&
        allMissingResolved &&
        allQuestionsConfirmed;

      return {
        ...cat,
        resolved,
        question_ids: catQuestions.map((q) => q.id),
      };
    }
  );

  return {
    categories,
    resolvedCount: categories.filter((c) => c.resolved).length,
  };
}

function rebuildBriefFieldFromOriginal(
  field: BriefField,
  originalField: BriefField | undefined,
  nextAnswersMap: Record<string, string>
): BriefField {
  if (field.edited_by_user) return field;

  const entries = Object.entries(nextAnswersMap);
  if (entries.length === 0) {
    if (originalField) {
      return {
        ...originalField,
        confirmed_question_answers: {},
        answered_by_question_id: null,
      };
    }
    return {
      ...field,
      value: 'To be confirmed',
      is_confirmed: false,
      confirmed_question_answers: {},
      answered_by_question_id: null,
    };
  }

  const baseValue = originalField ? originalField.value : field.value;
  const baseIsConfirmed = originalField ? originalField.is_confirmed : field.is_confirmed;
  const answerSuffixes = entries.map(([qId, ans]) => `${qId}: ${ans}`);
  const lastQuestionId = entries[entries.length - 1][0];

  if (!baseIsConfirmed || baseValue === 'To be confirmed') {
    const joined =
      entries.length === 1 ? entries[0][1] : answerSuffixes.join('; ');
    return {
      ...field,
      value: joined,
      is_confirmed: true,
      confirmed_question_answers: nextAnswersMap,
      answered_by_question_id: lastQuestionId,
    };
  }

  return {
    ...field,
    value: `${baseValue}; ${answerSuffixes.join('; ')}`,
    is_confirmed: true,
    confirmed_question_answers: nextAnswersMap,
    answered_by_question_id: lastQuestionId,
  };
}

export function syncUnresolvedSummaryInBrief(
  analysis: AnalyzeResponse,
  fields: BriefField[],
  nextQuestions: ClarificationQuestion[],
  nextUnclear: Finding[],
  nextMissing: Finding[]
): BriefField[] {
  const { categories } = computeLiveCompleteness(
    analysis,
    nextUnclear,
    nextMissing,
    nextQuestions
  );

  const unresolvedLabels = categories
    .filter((cat) => !cat.resolved)
    .map((cat) => cat.label);

  const openQCount = nextQuestions.filter(
    (q) => getQuestionStatus(q) !== 'decision_confirmed'
  ).length;

  return fields.map((f) =>
    f.key === 'unresolved_decisions' && !f.edited_by_user
      ? {
          ...f,
          value:
            unresolvedLabels.length > 0
              ? unresolvedLabels.join(', ')
              : 'None — all 8 decision categories resolved',
          is_confirmed: unresolvedLabels.length === 0,
          client_hint:
            openQCount > 0 ? `${openQCount} open clarification question(s)` : null,
        }
      : f
  );
}

export function applyQuestionAnswer(
  state: WorkflowSyncInput,
  questionId: string,
  rawAnswerText: string,
  intent: 'note' | 'confirm'
): WorkflowSyncResult {
  const targetQuestion = state.questions.find((q) => q.id === questionId);
  if (!targetQuestion) return state;

  const trimmed = rawAnswerText.trim();
  const evaluation = classifyClarificationAnswer(targetQuestion, trimmed);

  // Enforce: an answer CANNOT become decision_confirmed unless it passes deterministic validation
  const effectiveStatus: ClarificationStatus =
    intent === 'confirm' && evaluation.canConfirm
      ? 'decision_confirmed'
      : evaluation.status === 'decision_confirmed'
        ? 'answer_received_unresolved'
        : evaluation.status;

  const isConfirmedDecision = effectiveStatus === 'decision_confirmed';

  const nextQuestions = state.questions.map((q) =>
    q.id === questionId
      ? {
          ...q,
          answer: trimmed,
          resolved: isConfirmedDecision,
          clarification_status: effectiveStatus,
          clarification_note: isConfirmedDecision
            ? null
            : evaluation.reason ||
              'Saved as unresolved note. Confirm once the client settles this decision.',
        }
      : q
  );

  // Check per-finding: a finding is resolved_by_user ONLY if a question resolving it is decision_confirmed
  const confirmedFindingIds = new Set<string>();
  const latestAnswerByFinding: Record<string, string> = {};
  for (const q of nextQuestions) {
    if (getQuestionStatus(q) === 'decision_confirmed') {
      for (const fid of q.finding_ids) {
        confirmedFindingIds.add(fid);
        latestAnswerByFinding[fid] = q.answer;
      }
    }
  }

  const nextUnclear = state.unclearFindings.map((f) =>
    targetQuestion.finding_ids.includes(f.id)
      ? {
          ...f,
          resolved_by_user: confirmedFindingIds.has(f.id),
          user_answer: confirmedFindingIds.has(f.id)
            ? latestAnswerByFinding[f.id]
            : trimmed || null,
        }
      : f
  );

  const nextMissing = state.missingFindings.map((f) =>
    targetQuestion.finding_ids.includes(f.id)
      ? {
          ...f,
          resolved_by_user: confirmedFindingIds.has(f.id),
          user_answer: confirmedFindingIds.has(f.id)
            ? latestAnswerByFinding[f.id]
            : trimmed || null,
        }
      : f
  );

  const originalBriefMap = new Map(
    state.analysis.brief_fields.map((f) => [f.key, f])
  );

  const nextBrief = state.briefFields.map((field) => {
    if (field.edited_by_user) return field;
    if (field.key === 'unresolved_decisions') return field;
    if (!field.asked_in_question_ids.includes(questionId)) return field;

    const currentAnswers = { ...(field.confirmed_question_answers ?? {}) };
    if (field.answered_by_question_id && Object.keys(currentAnswers).length === 0) {
      // Backwards compatibility if a saved draft predates confirmed_question_answers
      currentAnswers[field.answered_by_question_id] = field.value;
    }

    if (isConfirmedDecision) {
      if (
        field.key === 'developer_responsibilities' &&
        !trimmed.toLowerCase().includes('developer') &&
        !trimmed.toLowerCase().includes('agency')
      ) {
        return field;
      }
      currentAnswers[questionId] = trimmed;
    } else {
      delete currentAnswers[questionId];
    }

    return rebuildBriefFieldFromOriginal(
      field,
      originalBriefMap.get(field.key),
      currentAnswers
    );
  });

  const syncedBrief = syncUnresolvedSummaryInBrief(
    state.analysis,
    nextBrief,
    nextQuestions,
    nextUnclear,
    nextMissing
  );

  const originalDelivMap = new Map(
    state.analysis.deliverables.map((d) => [d.id, d])
  );

  const nextDeliverables = state.deliverables.map((d) => {
    if (!d.finding_id || !targetQuestion.finding_ids.includes(d.finding_id)) {
      return d;
    }
    const orig = originalDelivMap.get(d.id);
    if (orig && !orig.is_confirmed) {
      if (isConfirmedDecision) {
        return {
          ...d,
          is_confirmed: true,
          text: `${orig.text}: ${trimmed}`,
          completed: false,
        };
      }
      return { ...orig };
    }
    return d;
  });

  return {
    unclearFindings: nextUnclear,
    missingFindings: nextMissing,
    questions: nextQuestions,
    briefFields: syncedBrief,
    deliverables: nextDeliverables,
  };
}

export function reopenQuestionState(
  state: WorkflowSyncInput,
  questionId: string
): WorkflowSyncResult {
  const target = state.questions.find((q) => q.id === questionId);
  if (!target) return state;

  return applyQuestionAnswer(
    state,
    questionId,
    target.answer,
    'note'
  );
}