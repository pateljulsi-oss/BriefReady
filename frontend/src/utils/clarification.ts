import type {
  AnalyzeResponse,
  BriefField,
  CategoryCompleteness,
  ClarificationHistoryEntry,
  ClarificationQuestion,
  ClarificationStatus,
  ClarifyEvaluateResponsePayload,
  DeliverableItem,
  Finding,
} from '../types/analysis';

export interface ClarificationContext {
  confirmedItems?: string[];
  confirmedAnswers?: Record<string, string>;
  parentQuestion?: string | null;
  parentAnswer?: string | null;
  targetMissingParts?: string[];
}

export interface AnswerEvaluation {
  status: ClarificationStatus;
  canConfirm: boolean;
  isIncomplete: boolean;
  isContradictory: boolean;
  reason: string | null;
  followUpQuestion: string | null;
  missingParts: string[];
  contradictsWith: string[];
}

const UNDECIDED_PATTERN =
  /\b(haven't decided|have not decided|not decided|undecided|not sure|unsure|don't know|do not know|dont know|no idea|tbd|to be confirmed|to be determined|pending|ask later|check with|will let you know|not yet|still thinking|need to check|we'll see|we will see|not finalized|unsettled)\b/i;

const VAGUE_OR_TENTATIVE_PATTERN =
  /\b(asap|soon|quickly|modern|simple|clean|user-friendly|user friendly|professional|intuitive|fast|easy|scalable|seamless|maybe|probably|possibly|perhaps|around|approximately|roughly|a few|several|some|eventually|flexible|whatever works|up to you|anything works|looks good)\b/i;

const GENERIC_NON_ANSWER_PATTERN =
  /^(ok|okay|sure|thanks|thank you|noted|got it|cool|fine|alright|yes|yeah|yep|no|nope|hi|hello|test|asdf|none|n\/a|\?+|!+|\.+|-+)$/i;

const TEMPORAL_CONCRETE_PATTERN =
  /(\b\d{1,4}\b|\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|q[1-4]\s*20\d{2})\b)/i;

const DELIVERY_DATE_PATTERN =
  /(\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|week|weeks|days|20\d{2})\b|\b\d{1,2}[/-]\d{1,2}\b)/i;

const DATE_SIGNATURE_REGEX =
  /\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}(?:,?\s*\d{4})?|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/gi;

const CLARIFY_MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const NEGATION_PATTERN =
  /\b(no|not|never|without|don't|do not|does not|doesn't|should not|shouldn't|cannot|can't|won't|will not|exclude|excluding|excluded|free|unpaid)\b/i;

const CLAUSE_SPLIT_PATTERN =
  /[,.;]+|\b(?:but|however|whereas|while|except)\b/i;

const CAPABILITY_POLARITY_FAMILIES: { label: string; pattern: RegExp }[] = [
  {
    label: 'recurring billing',
    pattern: /\b(recurring(?:\s+(?:billing|payments?|subscriptions?))?|subscriptions?|auto-?renew)\b/i,
  },
  {
    label: 'online payment',
    pattern: /\b(online\s+payments?|payments?|pay\s+online|stripe|paypal|razorpay|square|checkout|credit\s+cards?)\b/i,
  },
  {
    label: 'user login/accounts',
    pattern: /\b(login|log\s+in|sign\s+in|signup|sign\s+up|authentication|sso|oauth|user\s+accounts?)\b/i,
  },
  {
    label: 'admin access/dashboard',
    pattern: /\b(admin\s+(?:dashboard|panel|access|portal)|cms)\b/i,
  },
  {
    label: 'delivery/shipping',
    pattern: /\b(delivery|shipping|pickup\s+only)\b/i,
  },
];

const NAMED_PAGE_REGEX =
  /\b(home|about|services?|pricing|contact|menu|faq|blog|portfolio|login|signup|dashboard|profile|settings|checkout|cart|catalog|booking|landing)\b/gi;

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function findInvalidCalendarDate(text: string): string | null {
  const yearFirstRegex = /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g;
  for (const m of text.matchAll(yearFirstRegex)) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (!isRealCalendarDate(y, mo, d)) {
      return `"${m[0]}" is not a valid calendar date.`;
    }
  }

  const mdyRegex =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:(?:\s*,\s*|\s+)(\d{4}))?\b/gi;
  for (const m of text.matchAll(mdyRegex)) {
    const mo = CLARIFY_MONTH_MAP[m[1].toLowerCase()];
    const d = Number(m[2]);
    const y = m[3] ? Number(m[3]) : 2024;
    if (!mo || !isRealCalendarDate(y, mo, d)) {
      return `"${m[0]}" is not a valid calendar date.`;
    }
  }

  const dmyRegex =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:(?:\s*,\s*|\s+)(\d{4}))?\b/gi;
  for (const m of text.matchAll(dmyRegex)) {
    const d = Number(m[1]);
    const mo = CLARIFY_MONTH_MAP[m[2].toLowerCase()];
    const y = m[3] ? Number(m[3]) : 2024;
    if (!mo || !isRealCalendarDate(y, mo, d)) {
      return `"${m[0]}" is not a valid calendar date.`;
    }
  }

  const withoutYearFirst = text.replace(yearFirstRegex, ' ');
  const slashNumericRegex = /\b(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?\b/g;
  for (const m of withoutYearFirst.matchAll(slashNumericRegex)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const yRaw = m[3];
    const y = yRaw
      ? yRaw.length === 2
        ? 2000 + Number(yRaw)
        : Number(yRaw)
      : 2024;
    const validMdy = isRealCalendarDate(y, a, b);
    const validDmy = isRealCalendarDate(y, b, a);
    if (!validMdy && !validDmy) {
      return `"${m[0]}" is not a valid calendar date.`;
    }
  }

  return null;
}

export function fromServerEvaluation(
  res: ClarifyEvaluateResponsePayload
): AnswerEvaluation {
  return {
    status: res.status,
    canConfirm: res.can_confirm,
    isIncomplete: res.is_incomplete,
    isContradictory: res.is_contradictory,
    reason: res.reason,
    followUpQuestion: res.follow_up_question,
    missingParts: res.missing_parts,
    contradictsWith: res.contradicts_with,
  };
}

export function getQuestionStatus(q: ClarificationQuestion): ClarificationStatus {
  if (q.clarification_status) return q.clarification_status;
  if (q.resolved && q.answer.trim()) return 'decision_confirmed';
  if (q.answer.trim()) return 'answer_received_unresolved';
  return 'awaiting_answer';
}

export function buildClarificationContext(
  analysis: AnalyzeResponse,
  questions: ClarificationQuestion[],
  targetQuestion?: ClarificationQuestion
): ClarificationContext {
  const confirmedItems = analysis.confirmed.map((c) => c.title);
  const confirmedAnswers: Record<string, string> = {};
  for (const q of questions) {
    if (getQuestionStatus(q) === 'decision_confirmed' && q.answer.trim()) {
      confirmedAnswers[q.id] = q.answer.trim();
    }
  }

  let parentQuestion: string | null = null;
  let parentAnswer: string | null = null;
  if (targetQuestion?.parent_question_id) {
    const parent = questions.find((q) => q.id === targetQuestion.parent_question_id);
    if (parent) {
      parentQuestion = parent.question;
      parentAnswer = parent.answer.trim() || null;
    }
  }

  return {
    confirmedItems,
    confirmedAnswers,
    parentQuestion,
    parentAnswer,
    targetMissingParts: targetQuestion?.target_missing_parts ?? [],
  };
}

export function extractCapabilityPolarities(text: string): Record<string, boolean> {
  const polarities: Record<string, boolean> = {};
  const clauses = text
    .split(CLAUSE_SPLIT_PATTERN)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    const subClauses = NEGATION_PATTERN.test(clause)
      ? clause
          .split(/\band\b/i)
          .map((s) => s.trim())
          .filter(Boolean)
      : [clause];

    for (const sub of subClauses) {
      const matched: { label: string; index: number; end: number }[] = [];
      for (const fam of CAPABILITY_POLARITY_FAMILIES) {
        const m = fam.pattern.exec(sub);
        if (m) {
          matched.push({ label: fam.label, index: m.index, end: m.index + m[0].length });
        }
      }
      if (matched.length === 0) continue;

      if (matched.length === 1) {
        const { label } = matched[0];
        const isNegated = NEGATION_PATTERN.test(sub);
        if (label in polarities && polarities[label] !== !isNegated) {
          polarities[`__internal_conflict__:${label}`] = false;
        }
        polarities[label] = !isNegated;
      } else {
        for (const item of matched) {
          const winStart = Math.max(0, item.index - 28);
          const winEnd = Math.min(sub.length, item.end + 20);
          const localWindow = sub.slice(winStart, winEnd);
          polarities[item.label] = !NEGATION_PATTERN.test(localWindow);
        }
      }
    }
  }

  return polarities;
}

function findDateSignatures(text: string): string[] {
  const matches = text.match(DATE_SIGNATURE_REGEX) ?? [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase().trim())));
}

function checkContradictions(
  question: ClarificationQuestion,
  trimmedAnswer: string,
  context: ClarificationContext
): string[] {
  const conflicts: string[] = [];
  const answerLower = trimmedAnswer.toLowerCase();

  const priorEntries: string[] = [...(context.confirmedItems ?? [])];
  for (const [qId, prevAns] of Object.entries(context.confirmedAnswers ?? {})) {
    if (qId !== question.id && qId !== question.parent_question_id && prevAns.trim()) {
      priorEntries.push(prevAns);
    }
  }

  const ansPolarities = extractCapabilityPolarities(trimmedAnswer);
  for (const key of Object.keys(ansPolarities)) {
    if (key.startsWith('__internal_conflict__:')) {
      const capName = key.split(':')[1];
      conflicts.push(
        `Answer both affirms and excludes ${capName} in the same reply.`
      );
    }
  }

  for (const [capLabel, ansAffirmed] of Object.entries(ansPolarities)) {
    if (capLabel.startsWith('__internal_conflict__:')) continue;
    for (const prior of priorEntries) {
      const priorPolarities = extractCapabilityPolarities(prior);
      if (capLabel in priorPolarities && priorPolarities[capLabel] !== ansAffirmed) {
        conflicts.push(
          `Conflicts with already-confirmed "${prior}" regarding ${capLabel}.`
        );
      }
    }
  }

  const ansDates = findDateSignatures(trimmedAnswer);
  if (ansDates.length > 1) {
    conflicts.push(
      `Answer mentions multiple conflicting dates (${ansDates.join(', ')}).`
    );
  }
  if (question.category === 'deadline' && ansDates.length > 0) {
    for (const prior of priorEntries) {
      const priorDates = findDateSignatures(prior);
      if (priorDates.length > 0 && ansDates.join('|') !== priorDates.join('|')) {
        conflicts.push(
          `Deadline "${trimmedAnswer}" conflicts with earlier confirmed "${prior}".`
        );
      }
    }
  }

  if (question.category === 'pages') {
    const countMatch = answerLower.match(/\b(\d+)\s+(?:pages?|screens?)\b/);
    const namedMatches = answerLower.match(NAMED_PAGE_REGEX) ?? [];
    const uniqueNamed = Array.from(new Set(namedMatches.map((m) => m.toLowerCase())));
    if (countMatch && uniqueNamed.length >= 2) {
      const stated = Number(countMatch[1]);
      if (stated !== uniqueNamed.length) {
        conflicts.push(
          `Answer says ${stated} page(s) but lists ${uniqueNamed.length} (${uniqueNamed.join(', ')}).`
        );
      }
    }

    const ansCount = answerLower.match(/\b(\d+)\s*-?\s*(?:pages?|screens?)\b/);
    if (ansCount) {
      for (const prior of priorEntries) {
        const priorCount = prior.toLowerCase().match(/\b(\d+)\s*-?\s*(?:pages?|screens?)\b/);
        if (priorCount && priorCount[1] !== ansCount[1]) {
          conflicts.push(
            `Page count (${ansCount[1]}) conflicts with earlier "${prior}".`
          );
        }
      }
    }
  }

  return Array.from(new Set(conflicts));
}

function checkIncompleteMultipart(
  question: ClarificationQuestion,
  trimmedAnswer: string,
  context: ClarificationContext
): { missingParts: string[]; followUp: string | null } {
  const qText = context.parentQuestion || question.question;
  const qLower = qText.toLowerCase();
  const combinedAnswer = context.parentAnswer
    ? `${context.parentAnswer} ${trimmedAnswer}`.trim()
    : trimmedAnswer;
  const aLower = combinedAnswer.toLowerCase();
  const targetParts = context.targetMissingParts ?? question.target_missing_parts ?? [];
  const missingParts: string[] = [];

  if (question.category === 'content') {
    const asksWhoCopy =
      qLower.includes('who will write') ||
      qLower.includes('who writes') ||
      qLower.includes('who will provide') ||
      qLower.includes('copy') ||
      targetParts.includes('who writes/provides the content copy');
    const asksPhotos =
      qLower.includes('photo') ||
      qLower.includes('image') ||
      qLower.includes('media') ||
      qLower.includes('how many');
    const asksFormat = qLower.includes('format') || targetParts.includes('file formats');
    const asksWhen =
      qLower.includes('by when') ||
      qLower.includes('exact date') ||
      qLower.includes('when will') ||
      qLower.includes('what date') ||
      targetParts.includes('delivery date');

    const mentionsCopyInAnswer =
      /\b(copy|text|write|writing|written|content|descriptions|copywriter)\b/i.test(
        aLower
      );
    if (asksWhoCopy && !mentionsCopyInAnswer) {
      missingParts.push('who writes/provides the content copy');
    }
    if (
      asksPhotos &&
      asksFormat &&
      !/\b(jpg|jpeg|png|svg|webp|mp4|pdf|raw|high-?res|format)\b/i.test(aLower)
    ) {
      missingParts.push('file formats');
    }
    if (
      asksWhen &&
      !DELIVERY_DATE_PATTERN.test(combinedAnswer) &&
      !aLower.includes('ready')
    ) {
      missingParts.push('delivery date');
    }

    const askedCount = [asksWhoCopy, asksPhotos || asksFormat, asksWhen].filter(Boolean).length;
    if ((askedCount >= 2 || targetParts.length > 0) && missingParts.length > 0) {
      return {
        missingParts,
        followUp: `Thanks for that detail. Please also confirm ${missingParts.join(' and ')}.`,
      };
    }
  }

  if (question.category === 'pages') {
    const onlyCount = /^(?:around\s+)?\d+\s*(?:pages?|screens?)?$/i.test(trimmedAnswer.toLowerCase());
    const hasListClue =
      trimmedAnswer.includes(',') || Boolean(trimmedAnswer.toLowerCase().match(NAMED_PAGE_REGEX));
    if (onlyCount && !hasListClue) {
      return {
        missingParts: ['specific page or screen names'],
        followUp: `You noted "${trimmedAnswer}"—please list the specific page or screen names (e.g., Home, Services, Pricing, Contact).`,
      };
    }
  }

  if (question.category === 'features' && qLower.includes('payment')) {
    const mentionsYesPayment =
      /\b(yes|upfront|pay online|online payment|paid|charge)\b/i.test(trimmedAnswer.toLowerCase());
    const ansPol = extractCapabilityPolarities(trimmedAnswer);
    const mentionsNoPayment = ansPol['online payment'] === false;
    const mentionsProvider =
      /\b(stripe|paypal|razorpay|square|upi|card|credit card|debit|bank transfer|invoice|cash)\b/i.test(
        trimmedAnswer.toLowerCase()
      );
    if (mentionsYesPayment && !mentionsNoPayment && !mentionsProvider) {
      return {
        missingParts: ['payment provider or accepted payment methods'],
        followUp:
          'Got it—payment is required. Which payment provider or methods should be supported (e.g., Stripe, PayPal, cards, invoice)?',
      };
    }
  }

  return { missingParts: [], followUp: null };
}

export function classifyClarificationAnswer(
  question: ClarificationQuestion,
  rawAnswer: string,
  context: ClarificationContext = {}
): AnswerEvaluation {
  const trimmed = rawAnswer.trim();

  if (!trimmed) {
    return {
      status: 'awaiting_answer',
      canConfirm: false,
      isIncomplete: false,
      isContradictory: false,
      reason: 'Enter the client’s response before saving or confirming.',
      followUpQuestion: null,
      missingParts: [],
      contradictsWith: [],
    };
  }

  if (UNDECIDED_PATTERN.test(trimmed)) {
    return {
      status: 'answer_received_unresolved',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason:
        'This response indicates the decision is still unsettled. Save it as an unresolved note—it will remain "To be confirmed" in the brief.',
      followUpQuestion: `Follow-up on ${question.id}: By what date will the client settle this decision so work is not blocked?`,
      missingParts: ['settled decision'],
      contradictsWith: [],
    };
  }

  if (GENERIC_NON_ANSWER_PATTERN.test(trimmed) || trimmed.length < 2) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason:
        'This reply is too generic or incomplete to confirm a requirement. Add concrete details or save it as an unresolved note.',
      followUpQuestion: `Could you provide the specific details for: ${question.question}`,
      missingParts: ['specific details'],
      contradictsWith: [],
    };
  }

  if (VAGUE_OR_TENTATIVE_PATTERN.test(trimmed)) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason:
        'This response uses tentative or vague wording (e.g. "ASAP", "maybe", "modern", "a few"). Clarify concrete details before confirming.',
      followUpQuestion:
        'Please replace tentative wording with concrete numbers, dates, or specific examples.',
      missingParts: ['concrete specifics'],
      contradictsWith: [],
    };
  }

  const invalidDateReason = findInvalidCalendarDate(trimmed);
  if (invalidDateReason) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason: `Invalid calendar date: ${invalidDateReason} Enter a real calendar date before confirming.`,
      followUpQuestion:
        'Please provide a valid calendar date (for example "July 15, 2026" or "2026-07-15").',
      missingParts: ['valid calendar date'],
      contradictsWith: [],
    };
  }

  if (
    question.category === 'deadline' &&
    !TEMPORAL_CONCRETE_PATTERN.test(trimmed)
  ) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason:
        'Deadline answers must state a specific calendar date, timeframe, or milestone date (for example "July 15, 2026" or "within 6 weeks").',
      followUpQuestion:
        'What exact calendar date or week number should be targeted for launch?',
      missingParts: ['exact calendar date'],
      contradictsWith: [],
    };
  }

  if (question.category === 'pages' && /^\$?\d[\d,.]*$/.test(trimmed)) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason:
        'Please name the required pages or screens (for example "Home, Services, Pricing, Contact").',
      followUpQuestion:
        'Which specific pages or screens should be included in that count?',
      missingParts: ['page or screen names'],
      contradictsWith: [],
    };
  }

  const conflicts = checkContradictions(question, trimmed, context);
  if (conflicts.length > 0) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: false,
      isContradictory: true,
      reason: `Contradiction detected: ${conflicts[0]}`,
      followUpQuestion: `Your reply ("${trimmed}") conflicts with an earlier confirmed detail (${conflicts[0]}). Which one should apply?`,
      missingParts: [],
      contradictsWith: conflicts,
    };
  }

  const { missingParts, followUp } = checkIncompleteMultipart(question, trimmed, context);
  if (missingParts.length > 0) {
    return {
      status: 'needs_clarification',
      canConfirm: false,
      isIncomplete: true,
      isContradictory: false,
      reason: `Incomplete answer—still missing: ${missingParts.join(', ')}.`,
      followUpQuestion: followUp,
      missingParts,
      contradictsWith: [],
    };
  }

  return {
    status: 'decision_confirmed',
    canConfirm: true,
    isIncomplete: false,
    isContradictory: false,
    reason: null,
    followUpQuestion: null,
    missingParts: [],
    contradictsWith: [],
  };
}

export function createFollowUpQuestion(
  questions: ClarificationQuestion[],
  parentId: string,
  followUpText: string,
  missingParts: string[] = [],
  parentPartialAnswer?: string
): { questions: ClarificationQuestion[]; createdQuestion: ClarificationQuestion | null } {
  const parent = questions.find((q) => q.id === parentId);
  const trimmedText = followUpText.trim();
  if (!parent || !trimmedText) {
    return { questions, createdQuestion: null };
  }

  const duplicate = questions.some(
    (q) =>
      q.parent_question_id === parent.id &&
      q.question.trim().toLowerCase() === trimmedText.toLowerCase()
  );
  if (duplicate) {
    return { questions, createdQuestion: null };
  }

  const existingMaxSeq = questions.reduce((maxSeq, q) => {
    const escapedParent = parent.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = q.id.match(new RegExp(`^${escapedParent}-F(\\d+)$`));
    return match ? Math.max(maxSeq, Number(match[1])) : maxSeq;
  }, 0);

  let nextSeq = Math.max(parent.follow_up_seq ?? 0, existingMaxSeq) + 1;
  const allIds = new Set(questions.map((q) => q.id));
  while (allIds.has(`${parent.id}-F${nextSeq}`)) {
    nextSeq += 1;
  }

  const followUpId = `${parent.id}-F${nextSeq}`;
  const childQuestion: ClarificationQuestion = {
    id: followUpId,
    question: trimmedText,
    reason: `Follow-up triggered by ${parent.id} to settle remaining details.`,
    finding_ids: parent.finding_ids,
    category: parent.category,
    priority: parent.priority,
    answer: '',
    resolved: false,
    clarification_status: 'awaiting_answer',
    clarification_note: null,
    parent_question_id: parent.id,
    target_missing_parts: missingParts,
    unresolved_parts: missingParts,
    follow_up_seq: 0,
    history: [],
  };

  const parentIdx = questions.findIndex((q) => q.id === parent.id);
  const updatedQuestions = questions.map((q) =>
    q.id === parent.id
      ? {
          ...q,
          answer: parentPartialAnswer !== undefined ? parentPartialAnswer.trim() : q.answer,
          unresolved_parts:
            missingParts.length > 0 ? missingParts : (q.unresolved_parts ?? []),
          follow_up_seq: nextSeq,
        }
      : q
  );
  updatedQuestions.splice(parentIdx + 1, 0, childQuestion);

  return { questions: updatedQuestions, createdQuestion: childQuestion };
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
              : `None — all ${categories.length} decision categories resolved`,
          is_confirmed: unresolvedLabels.length === 0,
          client_hint:
            openQCount > 0 ? `${openQCount} open clarification question(s)` : null,
        }
      : f
  );
}

function reconcileParentQuestions(
  analysis: AnalyzeResponse,
  questions: ClarificationQuestion[],
  affectedParentId: string | null | undefined
): { questions: ClarificationQuestion[]; promotedParentId: string | null; demotedParentId: string | null } {
  if (!affectedParentId) {
    return { questions, promotedParentId: null, demotedParentId: null };
  }

  const parent = questions.find((q) => q.id === affectedParentId);
  if (!parent) {
    return { questions, promotedParentId: null, demotedParentId: null };
  }

  const children = questions.filter((q) => q.parent_question_id === parent.id);
  if (children.length === 0) {
    return { questions, promotedParentId: null, demotedParentId: null };
  }

  const allChildrenConfirmed = children.every(
    (c) => getQuestionStatus(c) === 'decision_confirmed'
  );

  const rawBaseAnswer = parent.answer.split(' | Follow-up ')[0].trim();

  if (!allChildrenConfirmed) {
    const remainingParts = Array.from(
      new Set(
        children
          .filter((c) => getQuestionStatus(c) !== 'decision_confirmed')
          .flatMap((c) => c.unresolved_parts ?? c.target_missing_parts ?? [])
      )
    );
    const wasConfirmed = getQuestionStatus(parent) === 'decision_confirmed';

    const updated = questions.map((q) =>
      q.id === parent.id
        ? {
            ...q,
            answer: rawBaseAnswer,
            resolved: false,
            clarification_status: 'needs_clarification' as ClarificationStatus,
            unresolved_parts: remainingParts,
            clarification_note: 'Follow-up question(s) still open.',
          }
        : q
    );
    return {
      questions: updated,
      promotedParentId: null,
      demotedParentId: wasConfirmed ? parent.id : null,
    };
  }

  const childSummary = children.map((c) => `${c.id}: ${c.answer.trim()}`).join('; ');
  const combinedAnswer = rawBaseAnswer
    ? `${rawBaseAnswer} | Follow-up ${childSummary}`
    : childSummary;

  const ctx = buildClarificationContext(analysis, questions);
  const parentCheck = classifyClarificationAnswer(parent, combinedAnswer, ctx);

  if (!parentCheck.canConfirm) {
    const updated = questions.map((q) =>
      q.id === parent.id
        ? {
            ...q,
            answer: rawBaseAnswer,
            resolved: false,
            clarification_status: parentCheck.status,
            is_incomplete: parentCheck.isIncomplete,
            is_contradictory: parentCheck.isContradictory,
            unresolved_parts: parentCheck.missingParts,
            follow_up_question: parentCheck.followUpQuestion,
            clarification_note: parentCheck.reason,
          }
        : q
    );
    return { questions: updated, promotedParentId: null, demotedParentId: null };
  }

  const promoEntry: ClarificationHistoryEntry = {
    timestamp: new Date().toISOString(),
    answer: combinedAnswer,
    status: 'decision_confirmed',
    note: `Resolved via follow-up (${children.map((c) => c.id).join(', ')}).`,
  };
  const prevHistory = parent.history ?? [];
  const lastHist = prevHistory[prevHistory.length - 1];
  const nextHistory =
    lastHist && lastHist.answer === promoEntry.answer && lastHist.status === 'decision_confirmed'
      ? prevHistory
      : [...prevHistory, promoEntry];

  const updated = questions.map((q) =>
    q.id === parent.id
      ? {
          ...q,
          answer: combinedAnswer,
          resolved: true,
          clarification_status: 'decision_confirmed' as ClarificationStatus,
          clarification_note: null,
          follow_up_question: null,
          is_incomplete: false,
          is_contradictory: false,
          unresolved_parts: [],
          history: nextHistory,
        }
      : q
  );
  return { questions: updated, promotedParentId: parent.id, demotedParentId: null };
}

export function applyQuestionAnswer(
  state: WorkflowSyncInput,
  questionId: string,
  rawAnswerText: string,
  intent: 'note' | 'confirm',
  authoritativeEvaluation?: AnswerEvaluation
): WorkflowSyncResult {
  const targetQuestion = state.questions.find((q) => q.id === questionId);
  if (!targetQuestion) return state;

  const trimmed = rawAnswerText.trim();
  const context = buildClarificationContext(
    state.analysis,
    state.questions,
    targetQuestion
  );
  const evaluation =
    authoritativeEvaluation ??
    classifyClarificationAnswer(targetQuestion, trimmed, context);

  const effectiveStatus: ClarificationStatus =
    intent === 'confirm' && evaluation.canConfirm
      ? 'decision_confirmed'
      : evaluation.status === 'decision_confirmed'
        ? 'answer_received_unresolved'
        : evaluation.status;

  const isConfirmedDecision = effectiveStatus === 'decision_confirmed';
  const noteText = isConfirmedDecision
    ? null
    : evaluation.reason ||
      'Saved as unresolved note. Confirm once the client settles this decision.';

  const newHistoryEntry: ClarificationHistoryEntry = {
    timestamp: new Date().toISOString(),
    answer: trimmed || '(reopened)',
    status: effectiveStatus,
    note: noteText,
    follow_up_question: evaluation.followUpQuestion,
  };

  let nextQuestions = state.questions.map((q) => {
    if (q.id !== questionId) return q;
    const prevHistory = q.history ?? [];
    const lastEntry = prevHistory[prevHistory.length - 1];
    const isDuplicate =
      lastEntry &&
      lastEntry.answer === newHistoryEntry.answer &&
      lastEntry.status === newHistoryEntry.status;

    return {
      ...q,
      answer: trimmed,
      resolved: isConfirmedDecision,
      clarification_status: effectiveStatus,
      clarification_note: noteText,
      follow_up_question: evaluation.followUpQuestion,
      is_incomplete: evaluation.isIncomplete,
      is_contradictory: evaluation.isContradictory,
      unresolved_parts: isConfirmedDecision ? [] : evaluation.missingParts,
      history: isDuplicate ? prevHistory : [...prevHistory, newHistoryEntry],
    };
  });

  const parentSync = reconcileParentQuestions(
    state.analysis,
    nextQuestions,
    targetQuestion.parent_question_id
  );
  nextQuestions = parentSync.questions;

  const confirmedFindingIds = new Set<string>();
  const latestAnswerByFinding: Record<string, string> = {};

  const allFindingIds = new Set(
    [...state.unclearFindings, ...state.missingFindings].map((f) => f.id)
  );
  for (const fid of allFindingIds) {
    const linkedQuestions = nextQuestions.filter((q) => q.finding_ids.includes(fid));
    if (
      linkedQuestions.length > 0 &&
      linkedQuestions.every((q) => getQuestionStatus(q) === 'decision_confirmed')
    ) {
      confirmedFindingIds.add(fid);
      const primary = linkedQuestions.find((q) => !q.parent_question_id) ?? linkedQuestions[0];
      latestAnswerByFinding[fid] = primary.answer;
    }
  }

  const touchedFindingIds = new Set(targetQuestion.finding_ids);
  const nextUnclear = state.unclearFindings.map((f) =>
    touchedFindingIds.has(f.id)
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
    touchedFindingIds.has(f.id)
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

  const syncQuestionIds = [questionId];
  if (targetQuestion.parent_question_id) {
    syncQuestionIds.push(targetQuestion.parent_question_id);
  }

  const nextBrief = state.briefFields.map((field) => {
    if (field.edited_by_user) return field;
    if (field.key === 'unresolved_decisions') return field;

    const currentAnswers = { ...(field.confirmed_question_answers ?? {}) };
    if (field.answered_by_question_id && Object.keys(currentAnswers).length === 0) {
      currentAnswers[field.answered_by_question_id] = field.value;
    }

    let touchedField = false;
    for (const qId of syncQuestionIds) {
      const qObj = nextQuestions.find((item) => item.id === qId);
      if (!qObj) continue;

      const fieldTracksQ =
        field.asked_in_question_ids.includes(qId) ||
        (qObj.parent_question_id
          ? field.asked_in_question_ids.includes(qObj.parent_question_id)
          : false);
      if (!fieldTracksQ) continue;

      touchedField = true;
      if (qObj.parent_question_id && field.asked_in_question_ids.includes(qObj.parent_question_id)) {
        delete currentAnswers[qObj.id];
        continue;
      }

      if (getQuestionStatus(qObj) === 'decision_confirmed') {
        if (
          field.key === 'developer_responsibilities' &&
          !qObj.answer.toLowerCase().includes('developer') &&
          !qObj.answer.toLowerCase().includes('agency')
        ) {
          continue;
        }
        currentAnswers[qId] = qObj.answer;
      } else {
        delete currentAnswers[qId];
      }
    }

    if (!touchedField) return field;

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
    if (!d.finding_id || !touchedFindingIds.has(d.finding_id)) {
      return d;
    }
    const orig = originalDelivMap.get(d.id);
    if (orig && !orig.is_confirmed) {
      if (confirmedFindingIds.has(d.finding_id)) {
        return {
          ...d,
          is_confirmed: true,
          text: `${orig.text}: ${latestAnswerByFinding[d.finding_id]}`,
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

  const baseAnswer = target.answer.split(' | Follow-up ')[0].trim();
  return applyQuestionAnswer(state, questionId, baseAnswer, 'note');
}