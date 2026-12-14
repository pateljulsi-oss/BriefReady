import type {
  AcceptedScopeChangeRecord,
  AcceptedScopeChangeType,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  ApprovalState,
  ApprovalStatus,
  ApprovalTransitionResult,
  BriefField,
  ChangeRequestDocument,
  ChangeRequestExportPayload,
  ChangeRequestRevision,
  ClarificationQuestion,
  DeliverableItem,
  DetectedScopeChange,
  EffortUnit,
  ImpactCalculationResult,
  ImpactMetricDisplay,
  ImpactValidationErrors,
  ScopeBaselineItem,
  ScopeChangeSessionState,
  ScopeImpactAssessment,
} from '../types/analysis';
import { getQuestionStatus } from './clarification';
import { CATEGORY_LABELS } from './scopeChanges';

export const ALLOWED_APPROVAL_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  draft: ['awaiting_client_approval'],
  awaiting_client_approval: ['approved', 'rejected', 'revision_requested', 'draft'],
  revision_requested: ['draft', 'awaiting_client_approval'],
  rejected: ['draft'],
  approved: ['draft', 'revision_requested'],
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  draft: 'Draft',
  awaiting_client_approval: 'Awaiting Client Approval',
  approved: 'Approved',
  rejected: 'Rejected',
  revision_requested: 'Revision Requested',
};

const STRICT_NON_NEGATIVE_NUMBER_REGEX = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_FIRST_DATE_REGEX = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;
const NUMERIC_SLASH_DATE_REGEX = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/;
const MONTH_DAY_YEAR_REGEX =
  /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,\s*|\s+)(\d{4})$/i;
const DAY_MONTH_YEAR_REGEX =
  /^(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,\s*|\s+)(\d{4})$/i;

const MONTH_INDEX: Record<string, number> = {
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

export function createEmptyImpactAssessment(
  projectName = ''
): ScopeImpactAssessment {
  return {
    projectName,
    currency: '',
    originalBudgetInput: '',
    additionalCostInput: '',
    effortUnit: 'working_days',
    originalEffortInput: '',
    additionalEffortInput: '',
    originalDeadlineInput: '',
    revisedDeadlineInput: '',
    resourcesOrDependencies: '',
    notesAndAssumptions: '',
    updatedAt: null,
  };
}

export function createInitialApprovalState(): ApprovalState {
  return {
    status: 'draft',
    approvalDate: '',
    approvalNotes: '',
    lastUpdatedAt: null,
  };
}

export function isValidCalendarParts(
  year: number,
  month: number,
  day: number
): boolean {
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

export interface ParsedCalendarDate {
  provided: boolean;
  value: string | null;
  isoDate: string | null;
  error?: string;
}

function toIsoDateString(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseOptionalCalendarDate(
  rawInput: string,
  fieldLabel: string
): ParsedCalendarDate {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { provided: false, value: null, isoDate: null };
  }

  const normalizedSpaces = trimmed.replace(/\s+/g, ' ');

  const yearFirstMatch = YEAR_FIRST_DATE_REGEX.exec(normalizedSpaces);
  if (yearFirstMatch) {
    const year = Number(yearFirstMatch[1]);
    const month = Number(yearFirstMatch[2]);
    const day = Number(yearFirstMatch[3]);
    if (!isValidCalendarParts(year, month, day)) {
      return {
        provided: true,
        value: null,
        isoDate: null,
        error: `${fieldLabel} ("${normalizedSpaces}") is not a valid calendar date.`,
      };
    }
    return {
      provided: true,
      value: normalizedSpaces,
      isoDate: toIsoDateString(year, month, day),
    };
  }

  const mdyMatch = MONTH_DAY_YEAR_REGEX.exec(normalizedSpaces);
  if (mdyMatch) {
    const month = MONTH_INDEX[mdyMatch[1].toLowerCase()];
    const day = Number(mdyMatch[2]);
    const year = Number(mdyMatch[3]);
    if (!month || !isValidCalendarParts(year, month, day)) {
      return {
        provided: true,
        value: null,
        isoDate: null,
        error: `${fieldLabel} ("${normalizedSpaces}") is not a valid calendar date.`,
      };
    }
    return {
      provided: true,
      value: normalizedSpaces,
      isoDate: toIsoDateString(year, month, day),
    };
  }

  const dmyMatch = DAY_MONTH_YEAR_REGEX.exec(normalizedSpaces);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = MONTH_INDEX[dmyMatch[2].toLowerCase()];
    const year = Number(dmyMatch[3]);
    if (!month || !isValidCalendarParts(year, month, day)) {
      return {
        provided: true,
        value: null,
        isoDate: null,
        error: `${fieldLabel} ("${normalizedSpaces}") is not a valid calendar date.`,
      };
    }
    return {
      provided: true,
      value: normalizedSpaces,
      isoDate: toIsoDateString(year, month, day),
    };
  }

  const slashMatch = NUMERIC_SLASH_DATE_REGEX.exec(normalizedSpaces);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    const validMdy = isValidCalendarParts(year, first, second);
    const validDmy = isValidCalendarParts(year, second, first);

    if (!validMdy && !validDmy) {
      return {
        provided: true,
        value: null,
        isoDate: null,
        error: `${fieldLabel} ("${normalizedSpaces}") is not a valid calendar date.`,
      };
    }
    return {
      provided: true,
      value: null,
      isoDate: null,
      error: `${fieldLabel} uses an ambiguous numeric format. Use YYYY-MM-DD (e.g., 2027-05-10) or Month DD, YYYY (e.g., May 10, 2027).`,
    };
  }

  return {
    provided: true,
    value: null,
    isoDate: null,
    error: `${fieldLabel} must be a valid calendar date (e.g., May 10, 2027 or 2027-05-10).`,
  };
}

export function extractCalendarDateFromText(rawText: string): string | null {
  const candidates = [
    ...(rawText.match(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g) ?? []),
    ...(rawText.match(
      /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,\s*|\s+)\d{4}\b/gi
    ) ?? []),
    ...(rawText.match(
      /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,\s*|\s+)\d{4}\b/gi
    ) ?? []),
  ];

  for (const candidate of candidates) {
    const parsed = parseOptionalCalendarDate(candidate, 'Brief date');
    if (parsed.provided && !parsed.error && parsed.value) {
      return parsed.value;
    }
  }
  return null;
}

/**
 * Inspects confirmed brief fields only to provide an optional non-binding reference hint.
 * Never auto-populates or guesses an original budget or deadline.
 */
export function extractConfirmedBriefHints(briefFields: BriefField[]): {
  projectOverviewHint: string | null;
  confirmedConstraintHint: string | null;
  confirmedDeadlineHint: string | null;
  confirmedDeadlineReference: string | null;
  suggestedCurrency: string | null;
} {
  const overviewField = briefFields.find((f) => f.key === 'project_overview');
  const constraintsField = briefFields.find((f) => f.key === 'constraints');
  const deadlineField = briefFields.find((f) => f.key === 'deadline_constraints');

  const confirmedConstraintHint =
    constraintsField &&
    constraintsField.is_confirmed &&
    constraintsField.value.trim().toLowerCase() !== 'to be confirmed'
      ? constraintsField.value.trim()
      : null;

  const confirmedDeadlineReference =
    deadlineField &&
    deadlineField.is_confirmed &&
    deadlineField.value.trim().toLowerCase() !== 'to be confirmed'
      ? deadlineField.value.trim()
      : null;

  const confirmedDeadlineHint = confirmedDeadlineReference
    ? extractCalendarDateFromText(confirmedDeadlineReference)
    : null;

  const projectOverviewHint =
    overviewField &&
    overviewField.is_confirmed &&
    overviewField.value.trim().toLowerCase() !== 'to be confirmed'
      ? overviewField.value.trim()
      : null;

  let suggestedCurrency: string | null = null;
  if (confirmedConstraintHint) {
    if (
      confirmedConstraintHint.includes('₹') ||
      /\bINR\b/i.test(confirmedConstraintHint)
    ) {
      suggestedCurrency = 'INR';
    } else if (
      confirmedConstraintHint.includes('$') ||
      /\bUSD\b/i.test(confirmedConstraintHint)
    ) {
      suggestedCurrency = 'USD';
    } else if (
      confirmedConstraintHint.includes('€') ||
      /\bEUR\b/i.test(confirmedConstraintHint)
    ) {
      suggestedCurrency = 'EUR';
    } else if (
      confirmedConstraintHint.includes('£') ||
      /\bGBP\b/i.test(confirmedConstraintHint)
    ) {
      suggestedCurrency = 'GBP';
    }
  }

  return {
    projectOverviewHint,
    confirmedConstraintHint,
    confirmedDeadlineHint,
    confirmedDeadlineReference,
    suggestedCurrency,
  };
}

interface ParsedNumberField {
  provided: boolean;
  value: number | null;
  error?: string;
}

export function parseOptionalNonNegativeNumber(
  rawInput: string,
  fieldLabel: string
): ParsedNumberField {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { provided: false, value: null };
  }

  if (trimmed.startsWith('-')) {
    return {
      provided: true,
      value: null,
      error: `${fieldLabel} cannot be negative.`,
    };
  }

  if (!STRICT_NON_NEGATIVE_NUMBER_REGEX.test(trimmed)) {
    return {
      provided: true,
      value: null,
      error: `${fieldLabel} must be a valid non-negative number.`,
    };
  }

  const normalized = trimmed.replace(/,/g, '');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      provided: true,
      value: null,
      error: `${fieldLabel} must be a valid non-negative number.`,
    };
  }

  const rounded = Math.round(parsed * 100) / 100;
  return { provided: true, value: rounded };
}

function addDecimalsExact(a: number, b: number): number {
  const aMinor = Math.round(a * 100);
  const bMinor = Math.round(b * 100);
  return (aMinor + bMinor) / 100;
}

export function formatNumericValue(
  value: number,
  forceTwoDecimalsForCents = true
): string {
  const hasFraction = !Number.isInteger(value);
  return value.toLocaleString('en-US', {
    minimumFractionDigits: forceTwoDecimalsForCents && hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function formatCurrencyAmount(amount: number, currency: string): string {
  const cleanCurrency = currency.trim();
  const formattedNum = formatNumericValue(amount, true);
  if (!cleanCurrency) {
    return `${formattedNum} (currency not specified)`;
  }
  if (/^[₹$€£]$/.test(cleanCurrency)) {
    return `${cleanCurrency}${formattedNum}`;
  }
  return `${cleanCurrency} ${formattedNum}`;
}

export function formatEffortAmount(amount: number, unit: EffortUnit): string {
  const formattedNum = formatNumericValue(amount, false);
  if (unit === 'hours') {
    return `${formattedNum} ${amount === 1 ? 'hour' : 'hours'}`;
  }
  return `${formattedNum} ${amount === 1 ? 'working day' : 'working days'}`;
}

function buildMissingMetric(
  label: string,
  sourceLabel = 'Not provided'
): ImpactMetricDisplay {
  return {
    label,
    value: null,
    formattedValue: 'Not provided',
    source: 'not_provided',
    sourceLabel,
  };
}

export function calculateImpactTotals(
  assessment: ScopeImpactAssessment
): ImpactCalculationResult {
  const errors: ImpactValidationErrors = {};
  const cleanCurrency = assessment.currency.trim();

  const origBudgetParsed = parseOptionalNonNegativeNumber(
    assessment.originalBudgetInput,
    'Original budget'
  );
  if (origBudgetParsed.error) {
    errors.originalBudgetInput = origBudgetParsed.error;
  }

  const addCostParsed = parseOptionalNonNegativeNumber(
    assessment.additionalCostInput,
    'Additional cost'
  );
  if (addCostParsed.error) errors.additionalCostInput = addCostParsed.error;

  const origEffortParsed = parseOptionalNonNegativeNumber(
    assessment.originalEffortInput,
    'Original effort'
  );
  if (origEffortParsed.error) {
    errors.originalEffortInput = origEffortParsed.error;
  }

  const addEffortParsed = parseOptionalNonNegativeNumber(
    assessment.additionalEffortInput,
    'Additional effort'
  );
  if (addEffortParsed.error) errors.additionalEffortInput = addEffortParsed.error;

  const origDeadlineParsed = parseOptionalCalendarDate(
    assessment.originalDeadlineInput,
    'Original deadline'
  );
  if (origDeadlineParsed.error) {
    errors.originalDeadlineInput = origDeadlineParsed.error;
  }

  const revDeadlineParsed = parseOptionalCalendarDate(
    assessment.revisedDeadlineInput,
    'Revised deadline'
  );
  if (revDeadlineParsed.error) {
    errors.revisedDeadlineInput = revDeadlineParsed.error;
  }

  const originalBudget: ImpactMetricDisplay =
    origBudgetParsed.value !== null
      ? {
          label: 'Original budget',
          value: origBudgetParsed.value,
          formattedValue: formatCurrencyAmount(
            origBudgetParsed.value,
            cleanCurrency
          ),
          source: 'user_entered',
          sourceLabel: 'Entered by freelancer',
        }
      : buildMissingMetric('Original budget');

  const additionalCost: ImpactMetricDisplay =
    addCostParsed.value !== null
      ? {
          label: 'Additional cost',
          value: addCostParsed.value,
          formattedValue: formatCurrencyAmount(
            addCostParsed.value,
            cleanCurrency
          ),
          source: 'user_entered',
          sourceLabel: 'Entered by freelancer',
        }
      : buildMissingMetric('Additional cost');

  let revisedBudget: ImpactMetricDisplay;
  if (origBudgetParsed.value !== null && addCostParsed.value !== null) {
    const revisedAmount = addDecimalsExact(
      origBudgetParsed.value,
      addCostParsed.value
    );
    revisedBudget = {
      label: 'Revised total budget',
      value: revisedAmount,
      formattedValue: formatCurrencyAmount(revisedAmount, cleanCurrency),
      source: 'system_calculated',
      sourceLabel: 'System-calculated (Original + Additional)',
    };
  } else {
    revisedBudget = buildMissingMetric(
      'Revised total budget',
      origBudgetParsed.value === null && addCostParsed.value === null
        ? 'Not provided'
        : 'Not provided (requires both original budget and additional cost)'
    );
  }

  const originalEffort: ImpactMetricDisplay =
    origEffortParsed.value !== null
      ? {
          label: 'Original effort',
          value: origEffortParsed.value,
          formattedValue: formatEffortAmount(
            origEffortParsed.value,
            assessment.effortUnit
          ),
          source: 'user_entered',
          sourceLabel: 'Entered by freelancer',
        }
      : buildMissingMetric('Original effort');

  const additionalEffort: ImpactMetricDisplay =
    addEffortParsed.value !== null
      ? {
          label: 'Additional effort',
          value: addEffortParsed.value,
          formattedValue: formatEffortAmount(
            addEffortParsed.value,
            assessment.effortUnit
          ),
          source: 'user_entered',
          sourceLabel: 'Entered by freelancer',
        }
      : buildMissingMetric('Additional effort');

  let revisedEffort: ImpactMetricDisplay;
  if (origEffortParsed.value !== null && addEffortParsed.value !== null) {
    const revisedHoursOrDays = addDecimalsExact(
      origEffortParsed.value,
      addEffortParsed.value
    );
    revisedEffort = {
      label: 'Revised total effort',
      value: revisedHoursOrDays,
      formattedValue: formatEffortAmount(
        revisedHoursOrDays,
        assessment.effortUnit
      ),
      source: 'system_calculated',
      sourceLabel: 'System-calculated (Original + Additional)',
    };
  } else {
    revisedEffort = buildMissingMetric(
      'Revised total effort',
      origEffortParsed.value === null && addEffortParsed.value === null
        ? 'Not provided'
        : 'Not provided (requires both original effort and additional effort)'
    );
  }

  // Deadlines are strictly manual user inputs—never auto-calculated from effort estimates.
  const originalDeadline = origDeadlineParsed.error
    ? {
        value: 'Invalid date',
        source: 'not_provided' as const,
        sourceLabel: 'Invalid calendar date',
      }
    : origDeadlineParsed.value
      ? {
          value: origDeadlineParsed.value,
          source: 'user_entered' as const,
          sourceLabel: 'Manual date (entered by freelancer)',
        }
      : {
          value: 'Not provided',
          source: 'not_provided' as const,
          sourceLabel: 'Not provided',
        };

  const revisedDeadline = revDeadlineParsed.error
    ? {
        value: 'Invalid date',
        source: 'not_provided' as const,
        sourceLabel: 'Invalid calendar date',
      }
    : revDeadlineParsed.value
      ? {
          value: revDeadlineParsed.value,
          source: 'user_entered' as const,
          sourceLabel: 'Manual date (entered by freelancer)',
        }
      : {
          value: 'Not provided',
          source: 'not_provided' as const,
          sourceLabel: 'Not provided',
        };

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    currency: cleanCurrency,
    effortUnit: assessment.effortUnit,
    originalBudget,
    additionalCost,
    revisedBudget,
    originalEffort,
    additionalEffort,
    revisedEffort,
    originalDeadline,
    revisedDeadline,
  };
}

/**
 * Returns all accepted change records with their exact source follow-up message.
 * Uses persistent `scopeSession.acceptedChanges` (surviving consecutive comparisons)
 * and falls back cleanly to `scopeSession.result` when only `reviewDecisions` was set.
 */
export function getAcceptedScopeChangeRecords(
  scopeSession: ScopeChangeSessionState
): AcceptedScopeChangeRecord[] {
  if (
    scopeSession.acceptedChanges &&
    scopeSession.acceptedChanges.length > 0
  ) {
    return scopeSession.acceptedChanges.filter(
      (rec) =>
        rec.reviewStatus === 'accepted' &&
        rec.change.can_accept_as_confirmed &&
        rec.change.change_type !== 'needs_review'
    );
  }

  const changes = scopeSession.result?.changes ?? [];
  const sourceMsg =
    scopeSession.result?.new_message ?? scopeSession.newMessage ?? '';

  return changes
    .filter(
      (c) =>
        c.can_accept_as_confirmed &&
        c.change_type !== 'needs_review' &&
        scopeSession.reviewDecisions[c.id] === 'accepted'
    )
    .map((c, idx) => ({
      recordId: `ACC-${idx + 1}`,
      change: c,
      sourceMessage: sourceMsg,
      acceptedAt: scopeSession.lastComparedAt ?? '',
      reviewStatus: 'accepted' as const,
    }));
}

/**
 * Strict filter: only scope changes explicitly marked `accepted` (and eligible via
 * `can_accept_as_confirmed`) may enter Scope Impact Assessment.
 */
export function getAcceptedScopeChanges(
  scopeSession: ScopeChangeSessionState
): DetectedScopeChange[] {
  return getAcceptedScopeChangeRecords(scopeSession).map((r) => r.change);
}

export function hasChangeRequestDivergedFromRevision(params: {
  latestRevision: ChangeRequestRevision | null;
  acceptedRecords: AcceptedScopeChangeRecord[];
  assessment: ScopeImpactAssessment;
}): boolean {
  const { latestRevision, acceptedRecords, assessment } = params;
  if (!latestRevision) {
    return acceptedRecords.length > 0;
  }

  const revSig = latestRevision.document.newlyAcceptedChanges
    .map((c) => `${c.id}::${c.title}::${c.evidence.quote}`)
    .join('|');
  const curSig = acceptedRecords
    .map((r) => `${r.change.id}::${r.change.title}::${r.change.evidence.quote}`)
    .join('|');
  if (revSig !== curSig) {
    return true;
  }

  const snap = latestRevision.assessmentSnapshot;
  return (
    snap.projectName.trim() !== assessment.projectName.trim() ||
    snap.currency.trim() !== assessment.currency.trim() ||
    snap.originalBudgetInput.trim() !== assessment.originalBudgetInput.trim() ||
    snap.additionalCostInput.trim() !== assessment.additionalCostInput.trim() ||
    snap.effortUnit !== assessment.effortUnit ||
    snap.originalEffortInput.trim() !== assessment.originalEffortInput.trim() ||
    snap.additionalEffortInput.trim() !== assessment.additionalEffortInput.trim() ||
    snap.originalDeadlineInput.trim() !==
      assessment.originalDeadlineInput.trim() ||
    snap.revisedDeadlineInput.trim() !==
      assessment.revisedDeadlineInput.trim() ||
    snap.resourcesOrDependencies.trim() !==
      assessment.resourcesOrDependencies.trim() ||
    snap.notesAndAssumptions.trim() !== assessment.notesAndAssumptions.trim()
  );
}

export function getUnresolvedClarificationItems(params: {
  questions: ClarificationQuestion[];
  scopeSession: ScopeChangeSessionState;
}): string[] {
  const items: string[] = [];

  for (const q of params.questions) {
    if (getQuestionStatus(q) !== 'decision_confirmed') {
      const note = q.answer.trim() ? ` (note: "${q.answer.trim()}")` : '';
      items.push(`${q.id}: ${q.question}${note}`);
    }
  }

  for (const c of params.scopeSession.result?.changes ?? []) {
    if (
      params.scopeSession.reviewDecisions[c.id] === 'kept_for_clarification'
    ) {
      items.push(
        `${c.id} (Scope change kept for clarification): ${c.title} — "${c.evidence.quote}"`
      );
    }
  }

  return items;
}

export function buildOriginalBaselineScopeSnapshot(params: {
  analysis: AnalyzeResponse;
  questions: ClarificationQuestion[];
}): ScopeBaselineItem[] {
  const items: ScopeBaselineItem[] = [];
  const seen = new Set<string>();

  for (const f of params.analysis.confirmed) {
    const key = `${f.category}::${f.title.toLowerCase().trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: f.id,
      title: f.title,
      category: f.category,
      category_label: f.category_label || CATEGORY_LABELS[f.category],
      source: 'confirmed_finding',
      quote: f.evidence?.quote ?? null,
    });
  }

  for (const q of params.questions) {
    if (getQuestionStatus(q) !== 'decision_confirmed' || !q.answer.trim()) {
      continue;
    }
    const key = `${q.category}::${q.answer.toLowerCase().trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: q.id,
      title: q.answer.trim(),
      category: q.category,
      category_label: CATEGORY_LABELS[q.category],
      source: 'clarification_confirmed',
      quote: null,
    });
  }

  return items;
}

export function buildChangeRequestDocument(params: {
  analysis: AnalyzeResponse;
  questions: ClarificationQuestion[];
  deliverables: DeliverableItem[];
  scopeSession: ScopeChangeSessionState;
  assessment: ScopeImpactAssessment;
  approvalState: ApprovalState;
  hasUnsavedRevisionChanges?: boolean;
  createdAt?: string;
}): ChangeRequestDocument {
  const {
    analysis,
    questions,
    deliverables,
    scopeSession,
    assessment,
    approvalState,
    hasUnsavedRevisionChanges = false,
    createdAt = new Date().toISOString(),
  } = params;

  const acceptedRecords = getAcceptedScopeChangeRecords(scopeSession);
  const acceptedChanges = acceptedRecords.map((r) => r.change);
  const originalApprovedScope = buildOriginalBaselineScopeSnapshot({
    analysis,
    questions,
  });
  const impact = calculateImpactTotals(assessment);
  const itemsRequiringClarification = getUnresolvedClarificationItems({
    questions,
    scopeSession,
  });

  const originalDeliverables = analysis.deliverables.filter(
    (d) => d.is_confirmed
  );
  const revisedDeliverables = deliverables.filter((d) => d.is_confirmed);

  const projectName = assessment.projectName.trim() || 'Not provided';
  const resourcesOrDependencies =
    assessment.resourcesOrDependencies.trim() || 'Not provided';
  const notesAndAssumptions =
    assessment.notesAndAssumptions.trim() || 'Not provided';

  const requiresReapproval =
    hasUnsavedRevisionChanges &&
    (approvalState.status === 'approved' ||
      approvalState.status === 'awaiting_client_approval');

  const isClientApproved =
    approvalState.status === 'approved' && !hasUnsavedRevisionChanges;
  const effectiveStatus: ApprovalStatus = isClientApproved
    ? 'approved'
    : requiresReapproval
      ? 'revision_requested'
      : approvalState.status;

  const approvalNotice = isClientApproved
    ? 'Manually marked Approved by freelancer based on client confirmation (non-legally-binding record; no electronic signature).'
    : requiresReapproval
      ? 'Scope or estimates modified since last revision — save a new revision and re-submit for client approval.'
      : `Status: ${APPROVAL_STATUS_LABELS[effectiveStatus]} — Generating or exporting this document does not constitute client approval.`;

  const effectiveApprovalDate =
    effectiveStatus === 'approved' || effectiveStatus === 'rejected'
      ? approvalState.approvalDate.trim() || null
      : null;

  return {
    projectName,
    createdAt,
    originalApprovedScope,
    newlyAcceptedChanges: acceptedChanges,
    newlyAcceptedChangeRecords: acceptedRecords,
    originalDeliverables,
    revisedDeliverables,
    impact,
    resourcesOrDependencies,
    notesAndAssumptions,
    itemsRequiringClarification,
    approvalStatus: effectiveStatus,
    approvalDate: effectiveApprovalDate,
    approvalNotes: approvalState.approvalNotes.trim() || null,
    isClientApproved,
    approvalNotice,
  };
}

export function buildChangeRequestExportPayload(
  doc: ChangeRequestDocument,
  versionLabel: string
): ChangeRequestExportPayload {
  return {
    project_name: doc.projectName,
    version_label: versionLabel,
    created_at: doc.createdAt,
    original_scope: doc.originalApprovedScope.map(
      (item) => `${item.id}: ${item.title} (${item.category_label})`
    ),
    accepted_changes: doc.newlyAcceptedChangeRecords.map((rec) => ({
      id: rec.change.id,
      change_type: rec.change.change_type as AcceptedScopeChangeType,
      title: rec.change.title,
      category_label: rec.change.category_label,
      source_message: rec.sourceMessage,
      evidence_quote: rec.change.evidence.quote,
      evidence_start: rec.change.evidence.start,
      evidence_end: rec.change.evidence.end,
      review_status: 'accepted',
      related_baseline_id: rec.change.related_baseline_id,
      related_baseline_title: rec.change.related_baseline_title,
      reason: rec.change.reason,
    })),
    original_deliverables: doc.originalDeliverables.map((d) => d.text),
    revised_deliverables: doc.revisedDeliverables.map((d) => d.text),
    currency: doc.impact.currency,
    original_budget_amount: doc.impact.originalBudget.value,
    additional_cost_amount: doc.impact.additionalCost.value,
    original_effort_amount: doc.impact.originalEffort.value,
    additional_effort_amount: doc.impact.additionalEffort.value,
    original_budget: {
      label: doc.impact.originalBudget.label,
      formatted_value: doc.impact.originalBudget.formattedValue,
      source: doc.impact.originalBudget.source,
      source_label: doc.impact.originalBudget.sourceLabel,
    },
    additional_cost: {
      label: doc.impact.additionalCost.label,
      formatted_value: doc.impact.additionalCost.formattedValue,
      source: doc.impact.additionalCost.source,
      source_label: doc.impact.additionalCost.sourceLabel,
    },
    revised_budget: {
      label: doc.impact.revisedBudget.label,
      formatted_value: doc.impact.revisedBudget.formattedValue,
      source: doc.impact.revisedBudget.source,
      source_label: doc.impact.revisedBudget.sourceLabel,
    },
    original_effort: {
      label: doc.impact.originalEffort.label,
      formatted_value: doc.impact.originalEffort.formattedValue,
      source: doc.impact.originalEffort.source,
      source_label: doc.impact.originalEffort.sourceLabel,
    },
    additional_effort: {
      label: doc.impact.additionalEffort.label,
      formatted_value: doc.impact.additionalEffort.formattedValue,
      source: doc.impact.additionalEffort.source,
      source_label: doc.impact.additionalEffort.sourceLabel,
    },
    revised_effort: {
      label: doc.impact.revisedEffort.label,
      formatted_value: doc.impact.revisedEffort.formattedValue,
      source: doc.impact.revisedEffort.source,
      source_label: doc.impact.revisedEffort.sourceLabel,
    },
    original_deadline: doc.impact.originalDeadline.value,
    revised_deadline: doc.impact.revisedDeadline.value,
    resources_or_dependencies: doc.resourcesOrDependencies,
    notes_and_assumptions: doc.notesAndAssumptions,
    items_requiring_clarification: doc.itemsRequiringClarification,
    approval_status: doc.approvalStatus,
    approval_date: doc.approvalDate,
    approval_notes: doc.approvalNotes,
    approval_notice: doc.approvalNotice,
  };
}

export function isValidIsoCalendarDate(dateStr: string): boolean {
  const trimmed = dateStr.trim();
  if (!ISO_DATE_REGEX.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  return isValidCalendarParts(y, m, d);
}

export function canTransitionApprovalStatus(
  fromStatus: ApprovalStatus,
  toStatus: ApprovalStatus
): boolean {
  if (fromStatus === toStatus) return false;
  return ALLOWED_APPROVAL_TRANSITIONS[fromStatus].includes(toStatus);
}

export function transitionApprovalStatus(params: {
  currentState: ApprovalState;
  nextStatus: ApprovalStatus;
  acceptedChangesCount: number;
  approvalDate?: string;
  approvalNotes?: string;
  activeRevision?: ChangeRequestRevision | null;
  hasUnsavedRevisionChanges?: boolean;
  existingHistory: ApprovalHistoryEntry[];
  nowIso?: string;
}): ApprovalTransitionResult {
  const {
    currentState,
    nextStatus,
    acceptedChangesCount,
    approvalDate = '',
    approvalNotes = '',
    activeRevision = null,
    hasUnsavedRevisionChanges = false,
    existingHistory,
    nowIso = new Date().toISOString(),
  } = params;

  if (currentState.status === nextStatus) {
    return {
      ok: false,
      error: `Approval status is already "${APPROVAL_STATUS_LABELS[nextStatus]}".`,
    };
  }

  if (!canTransitionApprovalStatus(currentState.status, nextStatus)) {
    return {
      ok: false,
      error: `Cannot transition directly from "${APPROVAL_STATUS_LABELS[currentState.status]}" to "${APPROVAL_STATUS_LABELS[nextStatus]}".`,
    };
  }

  if (nextStatus === 'awaiting_client_approval' || nextStatus === 'approved') {
    if (acceptedChangesCount <= 0) {
      return {
        ok: false,
        error:
          'At least one accepted scope change is required before submitting for or recording client approval.',
      };
    }
    if (!activeRevision) {
      return {
        ok: false,
        error:
          'Save a Change Request revision (CR-v1, CR-v2, ...) before submitting for or recording client approval.',
      };
    }
    if (hasUnsavedRevisionChanges) {
      return {
        ok: false,
        error: `Accepted changes or impact estimates changed after ${activeRevision.label}. Save a new Change Request revision first.`,
      };
    }
  }

  const cleanDate = approvalDate.trim();
  if (nextStatus === 'approved') {
    if (!cleanDate) {
      return {
        ok: false,
        error:
          'Enter the date the client approved this change request (YYYY-MM-DD).',
      };
    }
    if (!isValidIsoCalendarDate(cleanDate)) {
      return {
        ok: false,
        error:
          'Approval date must be a valid calendar date in YYYY-MM-DD format.',
      };
    }
  } else if (cleanDate && !isValidIsoCalendarDate(cleanDate)) {
    return {
      ok: false,
      error: 'Date must be a valid calendar date in YYYY-MM-DD format.',
    };
  }

  // Only decision statuses ('approved', 'rejected') retain an explicit decision date;
  // resetting to 'draft', 'awaiting_client_approval', or 'revision_requested' clears
  // stale dates on the active state while leaving prior approvalHistory entries intact.
  const storesDecisionDate =
    nextStatus === 'approved' || nextStatus === 'rejected';
  const storedDate = storesDecisionDate ? cleanDate : '';
  const cleanNotes = approvalNotes.trim();
  const nextSeq = existingHistory.length + 1;
  const entry: ApprovalHistoryEntry = {
    id: `APR-${nextSeq}`,
    timestamp: nowIso,
    fromStatus: currentState.status,
    toStatus: nextStatus,
    changeRequestVersionId: activeRevision?.id ?? null,
    changeRequestVersionLabel: activeRevision?.label ?? null,
    approvalDate: storedDate || null,
    notes: cleanNotes || null,
    recordedBy: 'freelancer_manual',
  };

  return {
    ok: true,
    nextApprovalState: {
      status: nextStatus,
      approvalDate: storedDate,
      approvalNotes: cleanNotes,
      lastUpdatedAt: nowIso,
    },
    historyEntry: entry,
  };
}

/**
 * Append-only helper: returns a new array containing all prior entries plus the new event.
 * Never edits or deletes prior approval events.
 */
export function appendApprovalHistory(
  existing: ApprovalHistoryEntry[],
  entry: ApprovalHistoryEntry
): ApprovalHistoryEntry[] {
  return [...existing, { ...entry }];
}

/**
 * Append-only helper for Change Request Revisions (`CR-v1`, `CR-v2`, ...).
 * Preserves all previous Change Request snapshots.
 */
export function appendChangeRequestRevision(params: {
  existing: ChangeRequestRevision[];
  document: ChangeRequestDocument;
  assessment: ScopeImpactAssessment;
  revisionNote?: string;
  nowIso?: string;
}): { revisions: ChangeRequestRevision[]; created: ChangeRequestRevision } {
  const {
    existing,
    document,
    assessment,
    revisionNote = '',
    nowIso = new Date().toISOString(),
  } = params;

  const nextNum =
    existing.length > 0
      ? Math.max(...existing.map((r) => r.versionNumber)) + 1
      : 1;
  const label = `CR-v${nextNum}`;
  const created: ChangeRequestRevision = {
    id: label,
    versionNumber: nextNum,
    label,
    createdAt: nowIso,
    revisionNote:
      revisionNote.trim() ||
      (nextNum === 1
        ? 'Initial change request revision'
        : `Updated change request (${document.newlyAcceptedChanges.length} accepted change(s))`),
    document: JSON.parse(JSON.stringify(document)) as ChangeRequestDocument,
    assessmentSnapshot: JSON.parse(
      JSON.stringify(assessment)
    ) as ScopeImpactAssessment,
  };

  return {
    revisions: [...existing, created],
    created,
  };
}