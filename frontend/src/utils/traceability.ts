import type {
  AcceptedScopeChangeRecord,
  AnalyzeResponse,
  BriefField,
  BriefVersionSnapshot,
  ChangeRequestRevision,
  ClarificationQuestion,
  DecisionCategory,
  DeliverableItem,
  EvidenceSpan,
  EvidenceVerificationStatus,
  Finding,
  RequirementHistoryEntry,
  RequirementReviewState,
  RequirementStatus,
  RequirementTraceabilityOverride,
  ScopeChangeSessionState,
  ScopeEvidenceSpan,
  TraceabilityAnalysisResult,
  TraceabilityCoverageSummary,
  TraceabilityGap,
  TraceabilityRecord,
  TraceabilitySummaryCounts,
  TraceabilityWorkspaceState,
} from '../types/analysis';
import { getQuestionStatus } from './clarification';
import { CATEGORY_LABELS } from './scopeChanges';
import { getAcceptedScopeChangeRecords } from './scopeImpact';

const DELIVERABLE_APPLICABLE_CATEGORIES = new Set<DecisionCategory>([
  'project_type',
  'pages',
  'features',
]);

export function createEmptyTraceabilityState(): TraceabilityWorkspaceState {
  return { overrides: {} };
}

export function isDeliverableApplicableCategory(
  category: DecisionCategory
): boolean {
  return DELIVERABLE_APPLICABLE_CATEGORIES.has(category);
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function defaultBriefKeyForCategory(
  category: DecisionCategory,
  title: string,
  description: string
): string {
  switch (category) {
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
      const combined = `${title} ${description}`.toLowerCase();
      return combined.includes('developer')
        ? 'developer_responsibilities'
        : 'client_responsibilities';
    }
  }
}

export function verifyTraceabilityEvidence(
  sourceText: string,
  evidence: EvidenceSpan | ScopeEvidenceSpan | null,
  isClaimSupported = true
): { status: EvidenceVerificationStatus; note: string } {
  if (!evidence || !evidence.quote.trim()) {
    return {
      status: 'unverified_or_broken',
      note: 'No verifiable quote span found in source message.',
    };
  }
  if (!evidence.verified) {
    return {
      status: 'unverified_or_broken',
      note: 'Quote could not be verified verbatim against source text.',
    };
  }
  if (
    evidence.start < 0 ||
    evidence.start >= evidence.end ||
    evidence.end > sourceText.length
  ) {
    return {
      status: 'unverified_or_broken',
      note: `Evidence offsets (${evidence.start}–${evidence.end}) fall outside source text bounds.`,
    };
  }
  if (sourceText.slice(evidence.start, evidence.end) !== evidence.quote) {
    return {
      status: 'unverified_or_broken',
      note: `Quote does not match source text slice at chars ${evidence.start}–${evidence.end}.`,
    };
  }
  if (!isClaimSupported) {
    return {
      status: 'unverified_or_broken',
      note: 'Quote exists in source, but claim-support check downgraded it for human review.',
    };
  }
  return {
    status: 'verified',
    note: `Exact substring verified at chars ${evidence.start}–${evidence.end}.`,
  };
}

function resolveBriefMapping(params: {
  sourceId: string;
  category: DecisionCategory;
  title: string;
  description: string;
  status: RequirementStatus;
  linkedQuestionIds: string[];
  briefFields: BriefField[];
  override?: RequirementTraceabilityOverride;
}): { key: string | null; label: string; uncertain: boolean } {
  const {
    sourceId,
    category,
    title,
    description,
    status,
    linkedQuestionIds,
    briefFields,
    override,
  } = params;

  const briefMap = new Map(briefFields.map((f) => [f.key, f]));

  // Validate explicit override against current briefFields (ignore stale/invalid keys)
  if (override && 'briefSectionKey' in override) {
    if (override.briefSectionKey === null) {
      return { key: null, label: 'Needs mapping', uncertain: true };
    }
    if (override.briefSectionKey && briefMap.has(override.briefSectionKey)) {
      const target = briefMap.get(override.briefSectionKey)!;
      return { key: target.key, label: target.label, uncertain: false };
    }
  }

  if (
    status === 'Needs Clarification' ||
    status === 'Unresolved' ||
    status === 'Removed'
  ) {
    return {
      key: null,
      label: status === 'Removed' ? 'Removed from brief' : 'Needs mapping',
      uncertain: status !== 'Removed',
    };
  }

  const candidateKey = defaultBriefKeyForCategory(category, title, description);
  const candidateField = briefMap.get(candidateKey);

  const fieldLinksQuestion = (field: BriefField): boolean =>
    (Boolean(field.answered_by_question_id) &&
      linkedQuestionIds.includes(field.answered_by_question_id!)) ||
    Boolean(
      field.confirmed_question_answers &&
        linkedQuestionIds.some(
          (qid) => qid in field.confirmed_question_answers!
        )
    );

  if (candidateField) {
    const directlyCited = candidateField.source_finding_ids.includes(sourceId);
    const questionLinked = fieldLinksQuestion(candidateField);
    const normFieldVal = normalizeText(candidateField.value);
    const normTitle = normalizeText(title);
    const valueContainsTitle =
      candidateField.is_confirmed &&
      normFieldVal !== 'to be confirmed' &&
      normTitle.length > 0 &&
      normFieldVal.includes(normTitle);

    if (directlyCited || questionLinked || valueContainsTitle) {
      return {
        key: candidateField.key,
        label: candidateField.label,
        uncertain: false,
      };
    }
  }

  // Also scan other fields if explicitly cited by source_finding_ids or answered question IDs
  for (const field of briefFields) {
    if (field.key === 'confirmed_requirements' || field.key === 'deliverables') {
      continue;
    }
    if (field.source_finding_ids.includes(sourceId) || fieldLinksQuestion(field)) {
      return { key: field.key, label: field.label, uncertain: false };
    }
  }

  if (status === 'Superseded') {
    return {
      key: candidateField ? candidateField.key : null,
      label: candidateField
        ? `${candidateField.label} (historical)`
        : 'Superseded',
      uncertain: false,
    };
  }

  return { key: null, label: 'Needs mapping', uncertain: true };
}

function resolveDeliverableMapping(params: {
  sourceId: string;
  title: string;
  evidenceQuote?: string | null;
  status: RequirementStatus;
  deliverables: DeliverableItem[];
  override?: RequirementTraceabilityOverride;
}): { ids: string[]; labels: string[] } {
  const {
    sourceId,
    title,
    evidenceQuote = null,
    status,
    deliverables,
    override,
  } = params;
  const delivMap = new Map(deliverables.map((d) => [d.id, d]));

  // Validate explicit override IDs against existing deliverables
  if (override && Array.isArray(override.deliverableIds)) {
    const validIds = override.deliverableIds.filter((id) => delivMap.has(id));
    return {
      ids: validIds,
      labels: validIds.map((id) => delivMap.get(id)!.text),
    };
  }

  if (status === 'Removed') {
    return { ids: [], labels: [] };
  }

  const matched: DeliverableItem[] = [];
  const normTitle = normalizeText(title);
  const normQuote = evidenceQuote ? normalizeText(evidenceQuote) : '';

  for (const d of deliverables) {
    if (d.finding_id === sourceId) {
      matched.push(d);
      continue;
    }
    if (!d.is_confirmed) continue;

    const normDeliv = normalizeText(d.text);
    const titleMatches =
      normTitle.length > 0 &&
      (normDeliv === normTitle || normDeliv.endsWith(`: ${normTitle}`));
    const quoteMatches =
      normQuote.length > 0 &&
      Boolean(d.quote) &&
      normalizeText(d.quote!) === normQuote;

    if (titleMatches || quoteMatches) {
      matched.push(d);
    }
  }

  return {
    ids: matched.map((d) => d.id),
    labels: matched.map((d) => d.text),
  };
}

function statusFromQuestions(
  linkedQuestions: ClarificationQuestion[],
  resolvedByUser?: boolean
): RequirementStatus {
  if (linkedQuestions.length === 0) {
    return resolvedByUser ? 'Confirmed' : 'Needs Clarification';
  }
  const statuses = linkedQuestions.map((q) => getQuestionStatus(q));
  if (statuses.every((s) => s === 'decision_confirmed')) {
    return 'Confirmed';
  }
  if (statuses.some((s) => s === 'answer_received_unresolved')) {
    return 'Unresolved';
  }
  return 'Needs Clarification';
}

function buildVersionLabelsForRequirement(
  reqTitle: string,
  sourceId: string,
  versions: BriefVersionSnapshot[],
  changeRequestVersions: ChangeRequestRevision[],
  acceptedChangeIds: string[] = []
): string[] {
  const labels: string[] = [];
  const normTitle = normalizeText(reqTitle);
  const accIdSet = new Set(acceptedChangeIds);

  for (const ver of versions) {
    const inConf = ver.analysis.confirmed.some((f) => f.id === sourceId);
    const inUnclear = ver.unclearFindings.some((f) => f.id === sourceId);
    const inMissing = ver.missingFindings.some((f) => f.id === sourceId);
    const inBrief = ver.briefFields.some(
      (b) =>
        b.source_finding_ids.includes(sourceId) ||
        (normTitle && normalizeText(b.value).includes(normTitle))
    );
    const inScopeAcc = Boolean(
      ver.scopeSession?.acceptedChanges?.some(
        (rec) => rec.recordId === sourceId || accIdSet.has(rec.recordId)
      )
    );
    if (inConf || inUnclear || inMissing || inBrief || inScopeAcc) {
      labels.push(ver.label);
    }
  }

  for (const cr of changeRequestVersions) {
    const recs = cr.document.newlyAcceptedChangeRecords ?? [];
    const inRecords = recs.some(
      (rec) =>
        rec.recordId === sourceId ||
        accIdSet.has(rec.recordId) ||
        rec.change.related_baseline_id === sourceId ||
        (normTitle && normalizeText(rec.change.title) === normTitle)
    );
    const inChangesFallback =
      recs.length === 0 &&
      cr.document.newlyAcceptedChanges.some(
        (c) =>
          c.related_baseline_id === sourceId ||
          (normTitle && normalizeText(c.title) === normTitle)
      );

    if (inRecords || inChangesFallback) {
      labels.push(cr.label);
    }
  }

  return Array.from(new Set(labels));
}

function matchTargetAcceptedRecord(
  laterRec: AcceptedScopeChangeRecord,
  priorRecords: AcceptedScopeChangeRecord[]
): AcceptedScopeChangeRecord | null {
  const targetId = laterRec.change.related_baseline_id;
  const targetTitle = laterRec.change.related_baseline_title;
  if (!targetId && !targetTitle) return null;

  for (let i = priorRecords.length - 1; i >= 0; i--) {
    const prior = priorRecords[i];
    if (targetId && prior.recordId === targetId) {
      return prior;
    }
    if (
      targetTitle &&
      normalizeText(prior.change.title) === normalizeText(targetTitle)
    ) {
      return prior;
    }
  }
  return null;
}

export interface BuildTraceabilityInput {
  analysis: AnalyzeResponse;
  unclearFindings: Finding[];
  missingFindings: Finding[];
  questions: ClarificationQuestion[];
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  scopeSession: ScopeChangeSessionState;
  versions: BriefVersionSnapshot[];
  changeRequestVersions?: ChangeRequestRevision[];
  traceabilityState?: TraceabilityWorkspaceState | null;
}

export function buildTraceabilityAnalysis(
  input: BuildTraceabilityInput
): TraceabilityAnalysisResult {
  const {
    analysis,
    unclearFindings,
    missingFindings,
    questions,
    briefFields,
    deliverables,
    scopeSession,
    versions,
    changeRequestVersions = [],
    traceabilityState,
  } = input;

  const overrides = traceabilityState?.overrides ?? {};
  const acceptedRecords = getAcceptedScopeChangeRecords(scopeSession);

  // Map accepted scope changes targeting baseline IDs OR earlier accepted records
  const supersedingByTargetId = new Map<string, AcceptedScopeChangeRecord[]>();
  const removalByTargetId = new Map<string, AcceptedScopeChangeRecord[]>();
  const resolvedPriorRecordTarget = new Map<string, AcceptedScopeChangeRecord>();

  for (let i = 0; i < acceptedRecords.length; i++) {
    const rec = acceptedRecords[i];
    const targetId = rec.change.related_baseline_id;
    const isRemoval = rec.change.change_type === 'potential_removal';
    const isSupersede =
      rec.change.change_type === 'changed' ||
      rec.change.change_type === 'conflict';

    if (!isRemoval && !isSupersede) continue;

    if (targetId) {
      if (isRemoval) {
        const list = removalByTargetId.get(targetId) ?? [];
        list.push(rec);
        removalByTargetId.set(targetId, list);
      } else {
        const list = supersedingByTargetId.get(targetId) ?? [];
        list.push(rec);
        supersedingByTargetId.set(targetId, list);
      }
    }

    const matchedPrior = matchTargetAcceptedRecord(
      rec,
      acceptedRecords.slice(0, i)
    );
    if (matchedPrior) {
      resolvedPriorRecordTarget.set(rec.recordId, matchedPrior);
      if (isRemoval) {
        const list = removalByTargetId.get(matchedPrior.recordId) ?? [];
        if (!list.some((x) => x.recordId === rec.recordId)) {
          list.push(rec);
          removalByTargetId.set(matchedPrior.recordId, list);
        }
      } else {
        const list = supersedingByTargetId.get(matchedPrior.recordId) ?? [];
        if (!list.some((x) => x.recordId === rec.recordId)) {
          list.push(rec);
          supersedingByTargetId.set(matchedPrior.recordId, list);
        }
      }
    }
  }

  const records: TraceabilityRecord[] = [];
  const seenIds = new Set<string>();

  const applyOverridesAndPush = (rec: TraceabilityRecord) => {
    if (seenIds.has(rec.id)) return;
    seenIds.add(rec.id);
    const ov = overrides[rec.id];
    const reviewState: RequirementReviewState =
      ov?.reviewState === 'reviewed' ? 'reviewed' : 'unreviewed';
    records.push({
      ...rec,
      reviewState,
      reviewNote: ov?.reviewNote ?? '',
      reviewedAt: ov?.reviewedAt ?? null,
    });
  };

  // 1. Original Confirmed findings (C1, C2, ...)
  for (const f of analysis.confirmed) {
    const reqId = `REQ-${f.id}`;
    const ov = overrides[reqId];
    const evCheck = verifyTraceabilityEvidence(
      analysis.original_request,
      f.evidence,
      f.evidence?.claim_supported !== false
    );

    const removals = removalByTargetId.get(f.id) ?? [];
    const superseders = supersedingByTargetId.get(f.id) ?? [];
    const linkedChangeIds = [...removals, ...superseders].map(
      (r) => r.recordId
    );

    let status: RequirementStatus =
      evCheck.status === 'verified' ? 'Confirmed' : 'Needs Clarification';
    if (removals.length > 0) {
      status = 'Removed';
    } else if (superseders.length > 0) {
      status = 'Superseded';
    }

    const history: RequirementHistoryEntry[] = [
      {
        timestamp: versions[0]?.createdAt ?? '',
        event: 'Extracted from original request',
        detail:
          evCheck.status === 'verified'
            ? `Verified verbatim quote "${f.evidence?.quote}" (chars ${f.evidence?.start}–${f.evidence?.end}).`
            : evCheck.note,
      },
    ];
    for (const sup of superseders) {
      history.push({
        timestamp: sup.acceptedAt,
        event: `Superseded by ${sup.recordId}`,
        detail: `Accepted scope change "${sup.change.title}" (${sup.change.id}) replaced this requirement.`,
      });
    }
    for (const rem of removals) {
      history.push({
        timestamp: rem.acceptedAt,
        event: `Removed by ${rem.recordId}`,
        detail: `Explicit removal accepted via ${rem.change.id} ("${rem.change.evidence.quote}").`,
      });
    }

    const briefMap = resolveBriefMapping({
      sourceId: f.id,
      category: f.category,
      title: f.title,
      description: f.description,
      status,
      linkedQuestionIds: [],
      briefFields,
      override: ov,
    });
    const delivMap = resolveDeliverableMapping({
      sourceId: f.id,
      title: f.title,
      evidenceQuote: f.evidence?.quote ?? null,
      status,
      deliverables,
      override: ov,
    });

    applyOverridesAndPush({
      id: reqId,
      sourceId: f.id,
      sourceOrigin: 'original_confirmed',
      title: f.title,
      description: f.description,
      category: f.category,
      categoryLabel: f.category_label || CATEGORY_LABELS[f.category],
      status,
      evidenceQuote: f.evidence?.quote ?? null,
      evidenceSourceLabel: 'Original client request',
      evidenceStart: f.evidence?.start ?? null,
      evidenceEnd: f.evidence?.end ?? null,
      evidenceStatus: evCheck.status,
      evidenceStatusNote: evCheck.note,
      briefSectionKey: briefMap.key,
      briefSectionLabel: briefMap.label,
      briefMappingUncertain: briefMap.uncertain,
      deliverableIds: delivMap.ids,
      deliverableLabels: delivMap.labels,
      deliverableApplicable: isDeliverableApplicableCategory(f.category),
      clarificationQuestionIds: [],
      acceptedScopeChangeIds: linkedChangeIds,
      supersededByChangeId:
        superseders.length > 0
          ? superseders[superseders.length - 1].recordId
          : null,
      supersedesRequirementId: null,
      reviewState: 'unreviewed',
      reviewNote: '',
      reviewedAt: null,
      history,
      relevantVersionLabels: buildVersionLabelsForRequirement(
        f.title,
        f.id,
        versions,
        changeRequestVersions,
        linkedChangeIds
      ),
    });
  }

  // 2. Original Unclear findings (U1, U2, ...)
  for (const f of unclearFindings) {
    const reqId = `REQ-${f.id}`;
    const ov = overrides[reqId];
    const linkedQuestions = questions.filter(
      (q) => q.finding_ids.includes(f.id) || q.id === f.related_question_id
    );
    const linkedQIds = linkedQuestions.map((q) => q.id);

    const removals = [
      ...(removalByTargetId.get(f.id) ?? []),
      ...linkedQIds.flatMap((qid) => removalByTargetId.get(qid) ?? []),
    ];
    const superseders = [
      ...(supersedingByTargetId.get(f.id) ?? []),
      ...linkedQIds.flatMap((qid) => supersedingByTargetId.get(qid) ?? []),
    ];
    const linkedChangeIds = Array.from(
      new Set([...removals, ...superseders].map((r) => r.recordId))
    );

    let status = statusFromQuestions(linkedQuestions, f.resolved_by_user);
    if (removals.length > 0) status = 'Removed';
    else if (superseders.length > 0) status = 'Superseded';

    const hasOriginalEvidence = f.evidence !== null;
    let evCheck: { status: EvidenceVerificationStatus; note: string };
    if (hasOriginalEvidence) {
      evCheck = verifyTraceabilityEvidence(
        analysis.original_request,
        f.evidence,
        !f.downgraded || f.evidence?.claim_supported !== false
      );
      if (
        status === 'Confirmed' &&
        evCheck.status === 'unverified_or_broken' &&
        f.evidence &&
        f.evidence.verified &&
        f.evidence.start >= 0 &&
        f.evidence.end <= analysis.original_request.length &&
        analysis.original_request.slice(f.evidence.start, f.evidence.end) ===
          f.evidence.quote
      ) {
        evCheck = {
          status: 'not_applicable',
          note: 'Original claim was downgraded, then settled via client clarification.',
        };
      }
    } else if (status === 'Confirmed') {
      evCheck = {
        status: 'not_applicable',
        note: `Confirmed via client clarification (${linkedQIds.join(', ') || 'clarified'}).`,
      };
    } else {
      evCheck = {
        status: 'unverified_or_broken',
        note:
          f.reason ||
          'AI suggestion was downgraded because no matching quote existed in the original request.',
      };
    }

    const effectiveTitle =
      status === 'Confirmed' && f.user_answer
        ? `${f.title}: ${f.user_answer}`
        : f.title;

    const history: RequirementHistoryEntry[] = [
      {
        timestamp: versions[0]?.createdAt ?? '',
        event: f.downgraded
          ? 'Downgraded to Unclear during verification'
          : 'Flagged as Unclear wording',
        detail: f.reason || f.description,
      },
    ];
    for (const q of linkedQuestions) {
      if (q.answer.trim()) {
        history.push({
          timestamp: q.history?.[q.history.length - 1]?.timestamp ?? '',
          event: `Clarification ${q.id} (${getQuestionStatus(q).replace(/_/g, ' ')})`,
          detail: q.answer,
        });
      }
    }
    for (const sup of superseders) {
      history.push({
        timestamp: sup.acceptedAt,
        event: `Superseded by ${sup.recordId}`,
        detail: `Accepted scope change "${sup.change.title}" replaced this item.`,
      });
    }
    for (const rem of removals) {
      history.push({
        timestamp: rem.acceptedAt,
        event: `Removed by ${rem.recordId}`,
        detail: `Explicit removal accepted via ${rem.change.id}.`,
      });
    }

    const briefMap = resolveBriefMapping({
      sourceId: f.id,
      category: f.category,
      title: f.user_answer || f.title,
      description: f.description,
      status,
      linkedQuestionIds: linkedQIds,
      briefFields,
      override: ov,
    });
    const delivMap = resolveDeliverableMapping({
      sourceId: f.id,
      title: f.user_answer || f.title,
      evidenceQuote: f.evidence?.quote ?? null,
      status,
      deliverables,
      override: ov,
    });

    applyOverridesAndPush({
      id: reqId,
      sourceId: f.id,
      sourceOrigin: 'original_unclear',
      title: effectiveTitle,
      description: f.description,
      category: f.category,
      categoryLabel: f.category_label || CATEGORY_LABELS[f.category],
      status,
      evidenceQuote: f.evidence?.quote ?? null,
      evidenceSourceLabel: f.evidence
        ? 'Original client request'
        : 'Unverified AI claim',
      evidenceStart: f.evidence?.start ?? null,
      evidenceEnd: f.evidence?.end ?? null,
      evidenceStatus: evCheck.status,
      evidenceStatusNote: evCheck.note,
      briefSectionKey: briefMap.key,
      briefSectionLabel: briefMap.label,
      briefMappingUncertain: briefMap.uncertain,
      deliverableIds: delivMap.ids,
      deliverableLabels: delivMap.labels,
      deliverableApplicable: isDeliverableApplicableCategory(f.category),
      clarificationQuestionIds: linkedQIds,
      acceptedScopeChangeIds: linkedChangeIds,
      supersededByChangeId:
        superseders.length > 0
          ? superseders[superseders.length - 1].recordId
          : null,
      supersedesRequirementId: null,
      reviewState: 'unreviewed',
      reviewNote: '',
      reviewedAt: null,
      history,
      relevantVersionLabels: buildVersionLabelsForRequirement(
        f.user_answer || f.title,
        f.id,
        versions,
        changeRequestVersions,
        linkedChangeIds
      ),
    });
  }

  // 3. Original Missing decisions (M1, M2, ...)
  for (const f of missingFindings) {
    const reqId = `REQ-${f.id}`;
    const ov = overrides[reqId];
    const linkedQuestions = questions.filter(
      (q) => q.finding_ids.includes(f.id) || q.id === f.related_question_id
    );
    const linkedQIds = linkedQuestions.map((q) => q.id);

    const removals = [
      ...(removalByTargetId.get(f.id) ?? []),
      ...linkedQIds.flatMap((qid) => removalByTargetId.get(qid) ?? []),
    ];
    const superseders = [
      ...(supersedingByTargetId.get(f.id) ?? []),
      ...linkedQIds.flatMap((qid) => supersedingByTargetId.get(qid) ?? []),
    ];
    const linkedChangeIds = Array.from(
      new Set([...removals, ...superseders].map((r) => r.recordId))
    );

    let status = statusFromQuestions(linkedQuestions, f.resolved_by_user);
    if (removals.length > 0) status = 'Removed';
    else if (superseders.length > 0) status = 'Superseded';

    const effectiveTitle =
      status === 'Confirmed' && f.user_answer
        ? `${f.title}: ${f.user_answer}`
        : f.title;

    const history: RequirementHistoryEntry[] = [
      {
        timestamp: versions[0]?.createdAt ?? '',
        event: 'Detected as Missing decision',
        detail: f.description,
      },
    ];
    for (const q of linkedQuestions) {
      if (q.answer.trim()) {
        history.push({
          timestamp: q.history?.[q.history.length - 1]?.timestamp ?? '',
          event: `Clarification ${q.id} (${getQuestionStatus(q).replace(/_/g, ' ')})`,
          detail: q.answer,
        });
      }
    }
    for (const sup of superseders) {
      history.push({
        timestamp: sup.acceptedAt,
        event: `Superseded by ${sup.recordId}`,
        detail: `Accepted scope change "${sup.change.title}" replaced this requirement.`,
      });
    }
    for (const rem of removals) {
      history.push({
        timestamp: rem.acceptedAt,
        event: `Removed by ${rem.recordId}`,
        detail: `Explicit removal accepted via ${rem.change.id}.`,
      });
    }

    const briefMap = resolveBriefMapping({
      sourceId: f.id,
      category: f.category,
      title: f.user_answer || f.title,
      description: f.description,
      status,
      linkedQuestionIds: linkedQIds,
      briefFields,
      override: ov,
    });
    const delivMap = resolveDeliverableMapping({
      sourceId: f.id,
      title: f.user_answer || f.title,
      status,
      deliverables,
      override: ov,
    });

    applyOverridesAndPush({
      id: reqId,
      sourceId: f.id,
      sourceOrigin: 'original_missing',
      title: effectiveTitle,
      description: f.description,
      category: f.category,
      categoryLabel: f.category_label || CATEGORY_LABELS[f.category],
      status,
      evidenceQuote: null,
      evidenceSourceLabel:
        status === 'Confirmed'
          ? 'Confirmed via clarification (no original quote)'
          : 'Not mentioned in original request',
      evidenceStart: null,
      evidenceEnd: null,
      evidenceStatus: 'not_applicable',
      evidenceStatusNote:
        status === 'Confirmed'
          ? `Confirmed via client answer in ${linkedQIds.join(', ') || 'clarification'}.`
          : 'Missing decision in original request — evidence not invented.',
      briefSectionKey: briefMap.key,
      briefSectionLabel: briefMap.label,
      briefMappingUncertain: briefMap.uncertain,
      deliverableIds: delivMap.ids,
      deliverableLabels: delivMap.labels,
      deliverableApplicable: isDeliverableApplicableCategory(f.category),
      clarificationQuestionIds: linkedQIds,
      acceptedScopeChangeIds: linkedChangeIds,
      supersededByChangeId:
        superseders.length > 0
          ? superseders[superseders.length - 1].recordId
          : null,
      supersedesRequirementId: null,
      reviewState: 'unreviewed',
      reviewNote: '',
      reviewedAt: null,
      history,
      relevantVersionLabels: buildVersionLabelsForRequirement(
        f.user_answer || f.title,
        f.id,
        versions,
        changeRequestVersions,
        linkedChangeIds
      ),
    });
  }

  // 4. Custom clarification questions not linked to any U* / M* finding
  for (const q of questions) {
    if (q.finding_ids.length > 0 || q.parent_question_id) continue;
    const reqId = `REQ-${q.id}`;
    const ov = overrides[reqId];
    const removals = removalByTargetId.get(q.id) ?? [];
    const superseders = supersedingByTargetId.get(q.id) ?? [];
    const linkedChangeIds = [...removals, ...superseders].map(
      (r) => r.recordId
    );
    let status = statusFromQuestions([q]);
    if (removals.length > 0) status = 'Removed';
    else if (superseders.length > 0) status = 'Superseded';

    const title = q.answer.trim() ? q.answer.trim() : q.question;
    const briefMap = resolveBriefMapping({
      sourceId: q.id,
      category: q.category,
      title,
      description: q.reason,
      status,
      linkedQuestionIds: [q.id],
      briefFields,
      override: ov,
    });
    const delivMap = resolveDeliverableMapping({
      sourceId: q.id,
      title,
      status,
      deliverables,
      override: ov,
    });

    applyOverridesAndPush({
      id: reqId,
      sourceId: q.id,
      sourceOrigin: 'clarification_custom',
      title,
      description: q.question,
      category: q.category,
      categoryLabel: CATEGORY_LABELS[q.category],
      status,
      evidenceQuote: null,
      evidenceSourceLabel: 'Custom clarification question',
      evidenceStart: null,
      evidenceEnd: null,
      evidenceStatus: 'not_applicable',
      evidenceStatusNote: 'Created from custom clarification question.',
      briefSectionKey: briefMap.key,
      briefSectionLabel: briefMap.label,
      briefMappingUncertain: briefMap.uncertain,
      deliverableIds: delivMap.ids,
      deliverableLabels: delivMap.labels,
      deliverableApplicable: isDeliverableApplicableCategory(q.category),
      clarificationQuestionIds: [q.id],
      acceptedScopeChangeIds: linkedChangeIds,
      supersededByChangeId:
        superseders.length > 0
          ? superseders[superseders.length - 1].recordId
          : null,
      supersedesRequirementId: null,
      reviewState: 'unreviewed',
      reviewNote: '',
      reviewedAt: null,
      history: [
        {
          timestamp: '',
          event: 'Custom clarification added',
          detail: q.question,
        },
      ],
      relevantVersionLabels: buildVersionLabelsForRequirement(
        title,
        q.id,
        versions,
        changeRequestVersions,
        linkedChangeIds
      ),
    });
  }

  // 5. Accepted Scope Changes (added, changed, conflict) — never rejected or pending
  for (const rec of acceptedRecords) {
    const { change } = rec;
    const matchedPriorRec = resolvedPriorRecordTarget.get(rec.recordId);
    const isRemovalTargetingExistingBaseline =
      change.change_type === 'potential_removal' &&
      Boolean(change.related_baseline_id) &&
      seenIds.has(`REQ-${change.related_baseline_id}`);
    const isRemovalTargetingPriorAcc =
      change.change_type === 'potential_removal' && Boolean(matchedPriorRec);

    if (isRemovalTargetingExistingBaseline || isRemovalTargetingPriorAcc) {
      continue;
    }

    const reqId = `REQ-${rec.recordId}`;
    const ov = overrides[reqId];
    const evCheck = verifyTraceabilityEvidence(
      rec.sourceMessage,
      change.evidence,
      true
    );

    const removalsOnThisAcc = removalByTargetId.get(rec.recordId) ?? [];
    const supersedersOnThisAcc = supersedingByTargetId.get(rec.recordId) ?? [];

    let status: RequirementStatus =
      change.change_type === 'potential_removal'
        ? 'Removed'
        : evCheck.status === 'verified'
          ? 'Confirmed'
          : 'Needs Clarification';
    if (removalsOnThisAcc.length > 0) {
      status = 'Removed';
    } else if (supersedersOnThisAcc.length > 0) {
      status = 'Superseded';
    }

    const supersedesReqId =
      (change.change_type === 'changed' || change.change_type === 'conflict') &&
      matchedPriorRec
        ? `REQ-${matchedPriorRec.recordId}`
        : (change.change_type === 'changed' ||
              change.change_type === 'conflict') &&
            change.related_baseline_id &&
            seenIds.has(`REQ-${change.related_baseline_id}`)
          ? `REQ-${change.related_baseline_id}`
          : null;

    const history: RequirementHistoryEntry[] = [
      {
        timestamp: rec.acceptedAt,
        event: `Accepted scope change ${change.id} (${change.change_type.replace('_', ' ')})`,
        detail:
          supersedesReqId !== null
            ? `Replaces ${supersedesReqId} with "${change.title}". Quote: "${change.evidence.quote}".`
            : `Added "${change.title}". Quote: "${change.evidence.quote}".`,
      },
    ];
    for (const sup of supersedersOnThisAcc) {
      history.push({
        timestamp: sup.acceptedAt,
        event: `Superseded by ${sup.recordId}`,
        detail: `Accepted scope change "${sup.change.title}" (${sup.change.id}) replaced this requirement.`,
      });
    }
    for (const rem of removalsOnThisAcc) {
      history.push({
        timestamp: rem.acceptedAt,
        event: `Removed by ${rem.recordId}`,
        detail: `Explicit removal accepted via ${rem.change.id} ("${rem.change.evidence.quote}").`,
      });
    }

    const briefMap = resolveBriefMapping({
      sourceId: change.id,
      category: change.category,
      title: change.title,
      description: change.description,
      status,
      linkedQuestionIds: [],
      briefFields,
      override: ov,
    });
    const delivMap = resolveDeliverableMapping({
      sourceId: change.id,
      title: change.title,
      evidenceQuote: change.evidence.quote,
      status,
      deliverables,
      override: ov,
    });

    const allLinkedChangeIds = Array.from(
      new Set([
        rec.recordId,
        ...removalsOnThisAcc.map((r) => r.recordId),
        ...supersedersOnThisAcc.map((r) => r.recordId),
      ])
    );

    applyOverridesAndPush({
      id: reqId,
      sourceId: rec.recordId,
      sourceOrigin: 'accepted_scope_change',
      title: change.title,
      description: change.description,
      category: change.category,
      categoryLabel: change.category_label || CATEGORY_LABELS[change.category],
      status,
      evidenceQuote: change.evidence.quote,
      evidenceSourceLabel: 'Accepted client follow-up message',
      evidenceStart: change.evidence.start,
      evidenceEnd: change.evidence.end,
      evidenceStatus: evCheck.status,
      evidenceStatusNote: evCheck.note,
      briefSectionKey: briefMap.key,
      briefSectionLabel: briefMap.label,
      briefMappingUncertain: briefMap.uncertain,
      deliverableIds: delivMap.ids,
      deliverableLabels: delivMap.labels,
      deliverableApplicable: isDeliverableApplicableCategory(change.category),
      clarificationQuestionIds: [],
      acceptedScopeChangeIds: allLinkedChangeIds,
      supersededByChangeId:
        supersedersOnThisAcc.length > 0
          ? supersedersOnThisAcc[supersedersOnThisAcc.length - 1].recordId
          : null,
      supersedesRequirementId: supersedesReqId,
      reviewState: 'unreviewed',
      reviewNote: '',
      reviewedAt: null,
      history,
      relevantVersionLabels: buildVersionLabelsForRequirement(
        change.title,
        rec.recordId,
        versions,
        changeRequestVersions,
        allLinkedChangeIds
      ),
    });
  }

  const summary = computeTraceabilitySummary(records);
  const coverage = computeTraceabilityCoverage(records);
  const gaps = detectTraceabilityGaps(records);

  return { records, summary, coverage, gaps };
}

export function computeTraceabilitySummary(
  records: TraceabilityRecord[]
): TraceabilitySummaryCounts {
  return {
    total: records.length,
    confirmed: records.filter((r) => r.status === 'Confirmed').length,
    needsClarification: records.filter(
      (r) => r.status === 'Needs Clarification'
    ).length,
    unresolved: records.filter((r) => r.status === 'Unresolved').length,
    superseded: records.filter((r) => r.status === 'Superseded').length,
    removed: records.filter((r) => r.status === 'Removed').length,
  };
}

export function computeTraceabilityCoverage(
  records: TraceabilityRecord[]
): TraceabilityCoverageSummary {
  const confirmed = records.filter((r) => r.status === 'Confirmed');
  const unresolvedOrClarifyingCount = records.filter(
    (r) => r.status === 'Needs Clarification' || r.status === 'Unresolved'
  ).length;
  const totalActive = confirmed.length + unresolvedOrClarifyingCount;

  let bothBriefAndDeliverable = 0;
  let briefOnly = 0;
  let deliverableOnly = 0;
  let neither = 0;
  let fullyCoveredConfirmed = 0;

  for (const rec of confirmed) {
    const hasBrief = rec.briefSectionKey !== null;
    const hasDeliv = rec.deliverableIds.length > 0;
    if (hasBrief && hasDeliv) bothBriefAndDeliverable += 1;
    else if (hasBrief) briefOnly += 1;
    else if (hasDeliv) deliverableOnly += 1;
    else neither += 1;

    if (hasBrief && (!rec.deliverableApplicable || hasDeliv)) {
      fullyCoveredConfirmed += 1;
    }
  }

  const confirmedMappingPercent =
    confirmed.length > 0
      ? Math.round((fullyCoveredConfirmed / confirmed.length) * 100)
      : 0;
  const overallScopeCoveragePercent =
    totalActive > 0
      ? Math.round((fullyCoveredConfirmed / totalActive) * 100)
      : 0;

  return {
    totalActive,
    confirmedCount: confirmed.length,
    unresolvedOrClarifyingCount,
    bothBriefAndDeliverable,
    briefOnly,
    deliverableOnly,
    neither,
    fullyCoveredConfirmed,
    confirmedMappingPercent,
    overallScopeCoveragePercent,
    explanation:
      'Confirmed coverage counts how many Confirmed requirements are mapped to their brief section (and a deliverable where applicable). Overall active coverage keeps Needs Clarification and Unresolved items in the denominator so coverage never reads 100% while open requirements remain.',
  };
}

export function detectTraceabilityGaps(
  records: TraceabilityRecord[]
): TraceabilityGap[] {
  const gaps: TraceabilityGap[] = [];

  for (const rec of records) {
    if (rec.evidenceStatus === 'unverified_or_broken') {
      gaps.push({
        requirementId: rec.id,
        requirementTitle: rec.title,
        gapType: 'broken_evidence',
        label: 'Unverified / broken evidence',
        detail: rec.evidenceStatusNote,
      });
    }

    if (rec.status === 'Needs Clarification' || rec.status === 'Unresolved') {
      gaps.push({
        requirementId: rec.id,
        requirementTitle: rec.title,
        gapType: 'needs_clarification',
        label: rec.status,
        detail:
          rec.clarificationQuestionIds.length > 0
            ? `Awaiting settled answer in ${rec.clarificationQuestionIds.join(', ')}.`
            : 'Requires client clarification before entering confirmed scope.',
      });
      continue;
    }

    if (rec.status === 'Superseded') {
      gaps.push({
        requirementId: rec.id,
        requirementTitle: rec.title,
        gapType: 'superseded',
        label: 'Superseded requirement',
        detail: rec.supersededByChangeId
          ? `Historical requirement replaced by ${rec.supersededByChangeId}.`
          : 'Replaced by a newer accepted scope change.',
      });
      continue;
    }

    if (rec.status === 'Removed') {
      continue;
    }

    // Confirmed requirement relationship checks
    if (rec.briefSectionKey === null) {
      gaps.push({
        requirementId: rec.id,
        requirementTitle: rec.title,
        gapType: 'missing_brief_section',
        label: 'Missing brief section',
        detail:
          'Confirmed requirement is not yet mapped to a Project Brief field ("Needs mapping").',
      });
    }

    // Only flag missing deliverable when the category actually uses deliverables
    if (rec.deliverableApplicable && rec.deliverableIds.length === 0) {
      gaps.push({
        requirementId: rec.id,
        requirementTitle: rec.title,
        gapType: 'missing_deliverable',
        label: 'Missing deliverable link',
        detail: `No deliverable item is linked for this ${rec.categoryLabel.toLowerCase()} requirement.`,
      });
    }
  }

  return gaps;
}

export function filterTraceabilityRecords(
  records: TraceabilityRecord[],
  searchQuery: string,
  statusFilter: RequirementStatus | 'All'
): TraceabilityRecord[] {
  const q = normalizeText(searchQuery);
  return records.filter((rec) => {
    if (statusFilter !== 'All' && rec.status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = normalizeText(
      [
        rec.id,
        rec.title,
        rec.description,
        rec.categoryLabel,
        rec.evidenceQuote ?? '',
        rec.briefSectionLabel,
        rec.deliverableLabels.join(' '),
        rec.clarificationQuestionIds.join(' '),
        rec.acceptedScopeChangeIds.join(' '),
      ].join(' ')
    );
    return haystack.includes(q);
  });
}

export function updateRequirementOverride(
  state: TraceabilityWorkspaceState,
  requirementId: string,
  patch: Partial<RequirementTraceabilityOverride>
): TraceabilityWorkspaceState {
  const prevOverride = state.overrides[requirementId] ?? {};
  return {
    overrides: {
      ...state.overrides,
      [requirementId]: {
        ...prevOverride,
        ...patch,
      },
    },
  };
}