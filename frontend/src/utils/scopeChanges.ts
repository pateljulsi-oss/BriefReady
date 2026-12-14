import type {
  AcceptedScopeChangeRecord,
  AnalyzeResponse,
  BriefField,
  ClarificationQuestion,
  DecisionCategory,
  DeliverableItem,
  DetectedScopeChange,
  ScopeBaselineItem,
  ScopeChangeSessionState,
} from '../types/analysis';
import { getQuestionStatus } from './clarification';

export const MAX_SCOPE_MESSAGE_CHARS = 6000;

export const CATEGORY_LABELS: Record<DecisionCategory, string> = {
  project_type: 'Project type',
  pages: 'Pages',
  features: 'Features',
  content: 'Content',
  design_direction: 'Design direction',
  deadline: 'Deadline',
  constraints: 'Constraints',
  responsibilities: 'Responsibilities',
  definition_of_done: 'Definition of done',
};

const BRIEF_KEY_TO_CATEGORY: Record<string, DecisionCategory> = {
  project_overview: 'project_type',
  confirmed_features: 'features',
  pages: 'pages',
  client_responsibilities: 'responsibilities',
  developer_responsibilities: 'responsibilities',
  deadline_constraints: 'deadline',
  constraints: 'constraints',
  definition_of_done: 'definition_of_done',
  design_direction: 'design_direction',
  content: 'content',
};

const DELIVERABLE_CATEGORIES = new Set<DecisionCategory>([
  'project_type',
  'features',
  'pages',
]);

export function createEmptyScopeSession(): ScopeChangeSessionState {
  return {
    newMessage: '',
    result: null,
    reviewDecisions: {},
    supersededBaselineIds: [],
    acceptedChanges: [],
    lastComparedAt: null,
  };
}

export function validateScopeMessage(rawMessage: string): string | null {
  if (!rawMessage || !rawMessage.trim()) {
    return 'Enter a new client message to compare against your confirmed scope.';
  }
  if (rawMessage.length > MAX_SCOPE_MESSAGE_CHARS) {
    return `Message is too long (${rawMessage.length.toLocaleString()} characters). Maximum allowed length is ${MAX_SCOPE_MESSAGE_CHARS.toLocaleString()} characters.`;
  }
  const normalized = rawMessage.replace(/\s+/g, ' ').trim();
  if (normalized.length < 5) {
    return 'Message is too short to compare. Enter at least a few words describing the change.';
  }
  return null;
}

function normalizeTitleKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function appendAcceptedScopeChangeRecord(
  existing: AcceptedScopeChangeRecord[],
  change: DetectedScopeChange,
  sourceMessage: string,
  acceptedAt = new Date().toISOString()
): AcceptedScopeChangeRecord[] {
  if (!change.can_accept_as_confirmed || change.change_type === 'needs_review') {
    return existing;
  }

  const alreadyRecorded = existing.some(
    (rec) =>
      (rec.sourceMessage === sourceMessage && rec.change.id === change.id) ||
      (rec.change.category === change.category &&
        normalizeTitleKey(rec.change.title) === normalizeTitleKey(change.title) &&
        rec.change.evidence.quote === change.evidence.quote)
  );
  if (alreadyRecorded) {
    return existing;
  }

  const nextNum = existing.length + 1;
  const record: AcceptedScopeChangeRecord = {
    recordId: `ACC-${nextNum}`,
    change: JSON.parse(JSON.stringify(change)) as DetectedScopeChange,
    sourceMessage,
    acceptedAt,
    reviewStatus: 'accepted',
  };
  return [...existing, record];
}

export function buildScopeBaseline(params: {
  analysis: AnalyzeResponse;
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  supersededBaselineIds?: string[];
}): ScopeBaselineItem[] {
  const {
    analysis,
    questions,
    briefFields,
    deliverables,
    supersededBaselineIds = [],
  } = params;
  const supersededSet = new Set(supersededBaselineIds);
  const items: ScopeBaselineItem[] = [];
  const seenKeys = new Set<string>();

  const pushItem = (item: ScopeBaselineItem) => {
    const cleanTitle = item.title.trim();
    if (!cleanTitle || cleanTitle.toLowerCase() === 'to be confirmed') return;
    const dedupeKey = `${item.category}::${normalizeTitleKey(cleanTitle)}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    items.push({ ...item, title: cleanTitle });
  };

  for (const f of analysis.confirmed) {
    if (supersededSet.has(f.id)) continue;
    pushItem({
      id: f.id,
      title: f.title,
      category: f.category,
      category_label: f.category_label || CATEGORY_LABELS[f.category],
      source: 'confirmed_finding',
      quote: f.evidence?.quote ?? null,
    });
  }

  for (const q of questions) {
    if (supersededSet.has(q.id)) continue;
    if (getQuestionStatus(q) !== 'decision_confirmed' || !q.answer.trim()) {
      continue;
    }
    pushItem({
      id: q.id,
      title: q.answer.trim(),
      category: q.category,
      category_label: CATEGORY_LABELS[q.category],
      source: 'clarification_confirmed',
      quote: null,
    });
  }

  for (const field of briefFields) {
    const mappedCategory = BRIEF_KEY_TO_CATEGORY[field.key];
    if (!mappedCategory) continue;
    if (!field.edited_by_user) continue;
    if (
      !field.value.trim() ||
      field.value.trim().toLowerCase() === 'to be confirmed'
    ) {
      continue;
    }

    const segments = field.value
      .split(';')
      .map((part) => part.trim())
      .filter(
        (part) =>
          part.length > 0 && part.toLowerCase() !== 'to be confirmed'
      );

    segments.forEach((segment, idx) => {
      const bfId = `BF-${field.key}-${idx + 1}`;
      if (supersededSet.has(bfId)) return;
      pushItem({
        id: bfId,
        title: segment,
        category: mappedCategory,
        category_label: CATEGORY_LABELS[mappedCategory],
        source: 'brief_edit',
        quote: null,
      });
    });
  }

  for (const d of deliverables) {
    if (!d.is_confirmed || d.finding_id !== null) continue;
    if (supersededSet.has(d.id)) continue;
    pushItem({
      id: d.id,
      title: d.text,
      category: 'features',
      category_label: CATEGORY_LABELS.features,
      source: 'deliverable',
      quote: d.quote ?? null,
    });
  }

  return items.slice(0, 150);
}

function targetBriefKeyForChange(change: DetectedScopeChange): string {
  switch (change.category) {
    case 'project_type':
      return 'project_overview';
    case 'pages':
      return 'pages';
    case 'features':
      return 'confirmed_features';
    case 'content':
      return 'content';
    case 'design_direction':
      return 'design_direction';
    case 'deadline':
      return 'deadline_constraints';
    case 'constraints':
      return 'constraints';
    case 'definition_of_done':
      return 'definition_of_done';
    case 'responsibilities': {
      const combined = `${change.title} ${change.description}`.toLowerCase();
      return combined.includes('developer')
        ? 'developer_responsibilities'
        : 'client_responsibilities';
    }
  }
}

function splitFieldParts(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'to be confirmed') {
    return [];
  }
  return trimmed
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.toLowerCase() !== 'to be confirmed');
}

function stripIdSuffix(part: string): string {
  return part.replace(/\s*\([A-Za-z0-9_-]+\)\s*$/, '').trim();
}

function matchesBaselineTarget(
  part: string,
  targetId: string | null,
  targetTitle: string | null
): boolean {
  const normPart = normalizeTitleKey(part);
  const normNoId = normalizeTitleKey(stripIdSuffix(part));
  if (targetId && part.includes(`(${targetId})`)) {
    return true;
  }
  if (targetTitle) {
    const normTitle = normalizeTitleKey(targetTitle);
    if (normPart === normTitle || normNoId === normTitle) {
      return true;
    }
    if (
      normPart.endsWith(`: ${normTitle}`) ||
      normNoId.endsWith(`: ${normTitle}`)
    ) {
      return true;
    }
  }
  return false;
}

function formatParts(parts: string[]): { value: string; is_confirmed: boolean } {
  if (parts.length === 0) {
    return { value: 'To be confirmed', is_confirmed: false };
  }
  return { value: parts.join('; '), is_confirmed: true };
}

function appendUniquePart(parts: string[], addition: string): string[] {
  const normAdd = normalizeTitleKey(stripIdSuffix(addition));
  if (parts.some((p) => normalizeTitleKey(stripIdSuffix(p)) === normAdd)) {
    return parts;
  }
  return [...parts, addition];
}

function replaceOrAppendPart(
  parts: string[],
  targetId: string | null,
  targetTitle: string | null,
  replacement: string
): string[] {
  let replaced = false;
  const next: string[] = [];

  for (const p of parts) {
    if (!replaced && matchesBaselineTarget(p, targetId, targetTitle)) {
      next.push(replacement);
      replaced = true;
    } else {
      next.push(p);
    }
  }

  if (!replaced) {
    return appendUniquePart(next, replacement);
  }
  const deduped: string[] = [];
  for (const item of next) {
    const norm = normalizeTitleKey(stripIdSuffix(item));
    if (
      !deduped.some(
        (existing) => normalizeTitleKey(stripIdSuffix(existing)) === norm
      )
    ) {
      deduped.push(item);
    }
  }
  return deduped;
}

function removeMatchingParts(
  parts: string[],
  targetId: string | null,
  targetTitle: string | null
): string[] {
  return parts.filter((p) => !matchesBaselineTarget(p, targetId, targetTitle));
}

export interface ApplyScopeChangeInput {
  change: DetectedScopeChange;
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
}

export interface ApplyScopeChangeResult {
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
}

export function applyAcceptedScopeChange({
  change,
  briefFields,
  deliverables,
}: ApplyScopeChangeInput): ApplyScopeChangeResult {
  const targetKey = targetBriefKeyForChange(change);
  const isDeliverableCategory = DELIVERABLE_CATEGORIES.has(change.category);
  const isRemoval = change.change_type === 'potential_removal';
  const isReplacement =
    change.change_type === 'changed' || change.change_type === 'conflict';

  const pruneTargetSourceId = (sourceIds: string[]): string[] =>
    change.related_baseline_id && (isRemoval || isReplacement)
      ? sourceIds.filter((id) => id !== change.related_baseline_id)
      : sourceIds;

  const nextBriefFields = briefFields.map((field) => {
    const parts = splitFieldParts(field.value);

    if (field.key === targetKey) {
      let updatedParts = parts;
      if (isRemoval) {
        updatedParts = removeMatchingParts(
          parts,
          change.related_baseline_id,
          change.related_baseline_title
        );
      } else if (isReplacement) {
        updatedParts = replaceOrAppendPart(
          parts,
          change.related_baseline_id,
          change.related_baseline_title,
          change.title
        );
      } else {
        updatedParts = appendUniquePart(parts, change.title);
      }

      const formatted = formatParts(updatedParts);
      return {
        ...field,
        value: formatted.value,
        is_confirmed: formatted.is_confirmed,
        source_finding_ids: pruneTargetSourceId(field.source_finding_ids),
        edited_by_user: true,
        answered_by_question_id: null,
      };
    }

    if (field.key === 'confirmed_requirements') {
      let updatedParts = parts;
      if (isRemoval) {
        updatedParts = removeMatchingParts(
          parts,
          change.related_baseline_id,
          change.related_baseline_title
        );
      } else if (isReplacement) {
        updatedParts = replaceOrAppendPart(
          parts,
          change.related_baseline_id,
          change.related_baseline_title,
          `${change.title} (${change.id})`
        );
      } else {
        updatedParts = appendUniquePart(parts, `${change.title} (${change.id})`);
      }

      const formatted = formatParts(updatedParts);
      return {
        ...field,
        value: formatted.value,
        is_confirmed: formatted.is_confirmed,
        source_finding_ids: pruneTargetSourceId(field.source_finding_ids),
        edited_by_user: true,
        answered_by_question_id: null,
      };
    }

    if (field.key === 'deliverables' && isDeliverableCategory) {
      let updatedParts = parts;
      if (isRemoval) {
        updatedParts = removeMatchingParts(
          parts,
          change.related_baseline_id,
          change.related_baseline_title
        );
      } else if (isReplacement) {
        updatedParts = replaceOrAppendPart(
          parts,
          change.related_baseline_id,
          change.related_baseline_title,
          change.title
        );
      } else {
        updatedParts = appendUniquePart(parts, change.title);
      }

      const formatted = formatParts(updatedParts);
      return {
        ...field,
        value: formatted.value,
        is_confirmed: formatted.is_confirmed,
        source_finding_ids: pruneTargetSourceId(field.source_finding_ids),
        edited_by_user: true,
        answered_by_question_id: null,
      };
    }

    // Cross-category conflict/replacement/removal cleanup: if the superseded or removed
    // baseline item lives in another brief field (e.g., "No online payments" in `constraints`
    // overridden by "Include Stripe checkout" in `features`), remove it cleanly from that field.
    if (
      (isRemoval || isReplacement) &&
      field.key !== 'unresolved_decisions' &&
      (change.related_baseline_id || change.related_baseline_title)
    ) {
      const cleanedParts = removeMatchingParts(
        parts,
        change.related_baseline_id,
        change.related_baseline_title
      );
      const hadMatchingSourceId =
        Boolean(change.related_baseline_id) &&
        field.source_finding_ids.includes(change.related_baseline_id!);
      if (cleanedParts.length !== parts.length || hadMatchingSourceId) {
        const formatted = formatParts(cleanedParts);
        return {
          ...field,
          value: formatted.value,
          is_confirmed: formatted.is_confirmed,
          source_finding_ids: pruneTargetSourceId(field.source_finding_ids),
          edited_by_user: true,
          answered_by_question_id: null,
        };
      }
    }

    return field;
  });

  let nextDeliverables = [...deliverables];

  if (isRemoval) {
    nextDeliverables = nextDeliverables.filter((d) => {
      if (
        change.related_baseline_id &&
        d.finding_id === change.related_baseline_id
      ) {
        return false;
      }
      if (
        change.related_baseline_title &&
        matchesBaselineTarget(
          d.text,
          change.related_baseline_id,
          change.related_baseline_title
        )
      ) {
        return false;
      }
      return true;
    });
  } else if (isReplacement) {
    let matchedDeliverable = false;
    nextDeliverables = nextDeliverables.map((d) => {
      const idMatches =
        Boolean(change.related_baseline_id) &&
        d.finding_id === change.related_baseline_id;
      const titleMatches =
        Boolean(change.related_baseline_title) &&
        matchesBaselineTarget(
          d.text,
          change.related_baseline_id,
          change.related_baseline_title
        );

      if (!matchedDeliverable && (idMatches || titleMatches)) {
        matchedDeliverable = true;
        return {
          ...d,
          text: change.title,
          finding_id: null,
          quote: change.evidence.quote,
          is_confirmed: true,
          completed: false,
        };
      }
      return d;
    });

    if (!matchedDeliverable && isDeliverableCategory) {
      const alreadyExists = nextDeliverables.some(
        (d) =>
          d.is_confirmed &&
          normalizeTitleKey(d.text) === normalizeTitleKey(change.title)
      );
      if (!alreadyExists) {
        nextDeliverables.push({
          id: `D-scope-${change.id}-${Date.now()}`,
          text: change.title,
          finding_id: null,
          quote: change.evidence.quote,
          is_confirmed: true,
          completed: false,
        });
      }
    }
  } else if (isDeliverableCategory) {
    const alreadyExists = nextDeliverables.some(
      (d) =>
        d.is_confirmed &&
        normalizeTitleKey(d.text) === normalizeTitleKey(change.title)
    );
    if (!alreadyExists) {
      nextDeliverables.push({
        id: `D-scope-${change.id}-${Date.now()}`,
        text: change.title,
        finding_id: null,
        quote: change.evidence.quote,
        is_confirmed: true,
        completed: false,
      });
    }
  }

  return {
    briefFields: nextBriefFields,
    deliverables: nextDeliverables,
  };
}