import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  History,
  Info,
  ListChecks,
  Search,
} from 'lucide-react';
import type {
  BriefField,
  DeliverableItem,
  RequirementStatus,
  RequirementTraceabilityOverride,
  TraceabilityAnalysisResult,
  TraceabilityRecord,
} from '../types/analysis';
import { filterTraceabilityRecords } from '../utils/traceability';

interface TraceabilityPanelProps {
  traceability: TraceabilityAnalysisResult;
  briefFields: BriefField[];
  deliverables: DeliverableItem[];
  isDemo: boolean;
  onUpdateOverride: (
    requirementId: string,
    patch: Partial<RequirementTraceabilityOverride>,
    commitVersion?: boolean
  ) => void;
  onResetOverride: (requirementId: string) => void;
  onGoToQuestions: () => void;
  onGoToBrief: () => void;
  onGoToScopeChanges: () => void;
}

const STATUS_BADGE_STYLES: Record<RequirementStatus, string> = {
  Confirmed: 'bg-plum text-cream border-plum',
  'Needs Clarification': 'bg-parchment text-umber border-terracotta/45',
  Unresolved: 'bg-muted-rose/45 text-umber border-umber/35',
  Superseded: 'bg-parchment/70 text-charcoal/75 border-umber/30',
  Removed: 'bg-terracotta/15 text-umber border-terracotta/45 line-through',
};

const FILTER_OPTIONS: (RequirementStatus | 'All')[] = [
  'All',
  'Confirmed',
  'Needs Clarification',
  'Unresolved',
  'Superseded',
  'Removed',
];

function EvidenceBadge({ record }: { record: TraceabilityRecord }) {
  if (record.evidenceStatus === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-plum/10 text-plum border border-plum/25">
        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Verified</span>
      </span>
    );
  }
  if (record.evidenceStatus === 'unverified_or_broken') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted-rose/50 text-umber border border-terracotta/45">
        <AlertTriangle className="w-3 h-3 text-terracotta shrink-0" aria-hidden="true" />
        <span>Unverified</span>
      </span>
    );
  }
  return (
    <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded bg-parchment/70 text-charcoal/70 border border-umber/20">
      N/A (missing/clarified)
    </span>
  );
}

export default function TraceabilityPanel({
  traceability,
  briefFields,
  deliverables,
  isDemo,
  onUpdateOverride,
  onResetOverride,
  onGoToQuestions,
  onGoToBrief,
  onGoToScopeChanges,
}: TraceabilityPanelProps) {
  const { records, summary, coverage, gaps } = traceability;
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RequirementStatus | 'All'>('All');
  const [selectedReqId, setSelectedReqId] = useState<string | null>(
    records[0]?.id ?? null
  );

  const filteredRecords = useMemo(
    () => filterTraceabilityRecords(records, searchQuery, statusFilter),
    [records, searchQuery, statusFilter]
  );

  useEffect(() => {
    if (
      selectedReqId &&
      !records.some((r) => r.id === selectedReqId)
    ) {
      setSelectedReqId(records[0]?.id ?? null);
    }
  }, [records, selectedReqId]);

  const selectedRecord =
    records.find((r) => r.id === selectedReqId) ?? filteredRecords[0] ?? null;

  const selectableBriefFields = briefFields.filter(
    (f) => f.key !== 'confirmed_requirements' && f.key !== 'unresolved_decisions'
  );
  const confirmedDeliverables = deliverables.filter((d) => d.is_confirmed);

  return (
    <main
      role="tabpanel"
      id="panel-traceability"
      aria-labelledby="tab-traceability"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      {isDemo && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg border border-terracotta/35 bg-muted-rose/30 text-xs text-charcoal flex items-center gap-2"
        >
          <Info className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
          <span>
            <strong>Demo mode active:</strong> Traceability records below are derived
            strictly from the built-in sample request findings.
          </span>
        </div>
      )}

      {/* A. SUMMARY & E. COVERAGE SUMMARY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Requirement traceability summary"
          className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl p-5 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-umber/15">
            <div className="flex items-center gap-2 text-plum">
              <ListChecks className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
              <h1 className="text-base font-semibold">Requirement Traceability</h1>
            </div>
            <span className="font-mono text-xs text-umber">
              {summary.total} tracked record(s)
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-lg bg-parchment/45 border border-umber/20">
              <p className="text-[11px] text-umber">Total</p>
              <p className="mt-1 text-lg font-semibold font-mono text-plum">
                {summary.total}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-parchment/60 border border-plum/25">
              <p className="text-[11px] text-plum">Confirmed</p>
              <p className="mt-1 text-lg font-semibold font-mono text-plum">
                {summary.confirmed}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-parchment/45 border border-terracotta/35">
              <p className="text-[11px] text-umber">Needs clarification</p>
              <p className="mt-1 text-lg font-semibold font-mono text-terracotta">
                {summary.needsClarification}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-parchment/45 border border-umber/25">
              <p className="text-[11px] text-umber">Unresolved</p>
              <p className="mt-1 text-lg font-semibold font-mono text-umber">
                {summary.unresolved}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-parchment/45 border border-umber/20">
              <p className="text-[11px] text-umber">Superseded</p>
              <p className="mt-1 text-lg font-semibold font-mono text-charcoal">
                {summary.superseded}
              </p>
              {summary.removed > 0 && (
                <p className="text-[10px] text-umber mt-0.5">
                  +{summary.removed} removed
                </p>
              )}
            </div>
          </div>

          <p className="mt-4 pt-3 border-t border-umber/15 text-[11px] text-charcoal/75 leading-relaxed">
            Every requirement links back to its original client quote (where present),
            clarification state, brief section, deliverables, and accepted scope changes
            using stable IDs.
          </p>
        </section>

        {/* E. COVERAGE SUMMARY */}
        <section
          aria-label="Traceability coverage summary"
          className="lg:col-span-5 bg-cream border border-umber/25 rounded-xl p-5 sm:p-6 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-umber/15">
            <h2 className="text-sm font-semibold text-plum">Coverage summary</h2>
            <span className="font-mono text-xs text-plum font-semibold">
              {coverage.overallScopeCoveragePercent}% active covered
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-charcoal/80">
                Active requirements confirmed &amp; mapped
              </span>
              <span className="font-mono text-plum font-semibold">
                {coverage.fullyCoveredConfirmed} / {coverage.totalActive} (
                {coverage.overallScopeCoveragePercent}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-umber/15 overflow-hidden">
              <div
                className="h-full bg-plum transition-all"
                style={{ width: `${coverage.overallScopeCoveragePercent}%` }}
              />
            </div>
            <p className="text-[11px] text-umber">
              Confirmed-only mapping: {coverage.fullyCoveredConfirmed} /{' '}
              {coverage.confirmedCount} ({coverage.confirmedMappingPercent}%) &middot;{' '}
              {coverage.unresolvedOrClarifyingCount} open item(s) still awaiting answers
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
            <div className="px-2.5 py-2 rounded bg-parchment/55 border border-plum/20 flex items-center justify-between">
              <span className="text-charcoal">Brief + Deliverable</span>
              <strong className="font-mono text-plum">
                {coverage.bothBriefAndDeliverable}
              </strong>
            </div>
            <div className="px-2.5 py-2 rounded bg-parchment/40 border border-umber/20 flex items-center justify-between">
              <span className="text-charcoal">Brief section only</span>
              <strong className="font-mono text-plum">{coverage.briefOnly}</strong>
            </div>
            <div className="px-2.5 py-2 rounded bg-parchment/40 border border-umber/20 flex items-center justify-between">
              <span className="text-charcoal">Deliverable only</span>
              <strong className="font-mono text-umber">
                {coverage.deliverableOnly}
              </strong>
            </div>
            <div className="px-2.5 py-2 rounded bg-parchment/40 border border-dashed border-umber/35 flex items-center justify-between">
              <span className="text-charcoal">Neither linked</span>
              <strong className="font-mono text-terracotta">{coverage.neither}</strong>
            </div>
          </div>

          <p className="text-[10px] text-charcoal/70 leading-relaxed">
            {coverage.explanation}
          </p>
        </section>
      </div>

      {/* D. TRACEABILITY GAPS */}
      <section
        aria-label="Traceability gaps"
        className="bg-cream border border-umber/25 rounded-xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-umber/15">
          <div className="flex items-center gap-2 text-plum">
            <AlertTriangle className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold">
              Traceability gaps &amp; review warnings ({gaps.length})
            </h2>
          </div>
          <span className="text-[11px] text-charcoal/70">
            Informational warnings for human review (optional relationships are not
            flagged)
          </span>
        </div>

        {gaps.length === 0 ? (
          <p className="mt-3 text-xs text-plum flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              No traceability gaps detected across active requirements and verified
              evidence.
            </span>
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {gaps.map((gap, idx) => (
              <li key={`${gap.requirementId}-${gap.gapType}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setSelectedReqId(gap.requirementId)}
                  className="w-full text-left p-3 rounded-lg bg-parchment/45 hover:bg-parchment/75 border border-umber/20 space-y-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-plum">
                      {gap.requirementId}
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-muted-rose/50 text-umber border border-terracotta/35">
                      {gap.label}
                    </span>
                  </div>
                  <p className="font-medium text-charcoal truncate">
                    {gap.requirementTitle}
                  </p>
                  <p className="text-[11px] text-charcoal/75 leading-snug break-words">
                    {gap.detail}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* B. REQUIREMENT TABLE + C. REQUIREMENT DETAIL VIEW */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* B. REQUIREMENT TABLE */}
        <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-umber/15 space-y-3 bg-parchment/45">
            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
              <h2 className="text-sm font-semibold text-plum">
                Traceability matrix ({filteredRecords.length})
              </h2>
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="w-3.5 h-3.5 text-umber absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search requirements"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, title, quote, brief..."
                  className="w-full pl-8 pr-3 py-1.5 min-h-[36px] text-xs rounded-md border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((opt) => {
                const active = statusFilter === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStatusFilter(opt)}
                    className={`px-2.5 py-1 min-h-[32px] rounded-md text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                      active
                        ? 'bg-plum text-cream'
                        : 'bg-cream border border-umber/20 text-charcoal/80 hover:bg-parchment'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredRecords.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-xs">
              <p className="font-semibold text-plum">
                {records.length === 0
                  ? 'No requirements extracted yet'
                  : 'No matching requirements found'}
              </p>
              <p className="text-charcoal/70">
                {records.length === 0
                  ? 'Analyze a client request or add clarification decisions to populate Requirement Traceability.'
                  : 'Clear the search filter or select "All" statuses to view all tracked requirements.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-plum text-cream text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">ID</th>
                      <th className="px-3 py-2.5 font-semibold">Requirement</th>
                      <th className="px-3 py-2.5 font-semibold">Evidence</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="px-3 py-2.5 font-semibold">Brief Section</th>
                      <th className="px-3 py-2.5 font-semibold">Deliverable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-umber/15">
                    {filteredRecords.map((rec) => {
                      const isSelected = selectedRecord?.id === rec.id;
                      return (
                        <tr
                          key={rec.id}
                          onClick={() => setSelectedReqId(rec.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-muted-rose/35'
                              : 'bg-cream hover:bg-parchment/55'
                          }`}
                        >
                          <td className="px-3 py-3 align-top font-mono font-semibold text-plum whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedReqId(rec.id)}
                              className="text-left hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 rounded"
                            >
                              {rec.id}
                            </button>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <p className="font-semibold text-charcoal break-words">
                              {rec.title}
                            </p>
                            <p className="text-[11px] text-umber mt-0.5">
                              {rec.categoryLabel}
                              {rec.reviewState === 'reviewed' ? ' · Reviewed' : ''}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top space-y-1">
                            <EvidenceBadge record={rec} />
                            {rec.evidenceQuote && (
                              <p className="italic text-[11px] text-plum/85 break-words max-w-[170px]">
                                &ldquo;{rec.evidenceQuote}&rdquo;
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <span
                              className={`inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                                STATUS_BADGE_STYLES[rec.status]
                              }`}
                            >
                              {rec.status}
                            </span>
                          </td>
                          <td className="px-3 py-3 align-top">
                            {rec.briefSectionKey ? (
                              <span className="text-charcoal font-medium">
                                {rec.briefSectionLabel}
                              </span>
                            ) : (
                              <span className="italic text-umber">
                                {rec.briefSectionLabel}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            {rec.deliverableLabels.length > 0 ? (
                              <span className="text-charcoal font-medium break-words">
                                {rec.deliverableLabels.join('; ')}
                              </span>
                            ) : rec.deliverableApplicable ? (
                              <span className="italic text-terracotta">Unlinked</span>
                            ) : (
                              <span className="text-charcoal/55">Optional / N/A</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (No Horizontal Overflow) */}
              <div className="md:hidden divide-y divide-umber/15">
                {filteredRecords.map((rec) => {
                  const isSelected = selectedRecord?.id === rec.id;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setSelectedReqId(rec.id)}
                      className={`w-full text-left p-4 space-y-2 transition-colors ${
                        isSelected ? 'bg-muted-rose/35' : 'bg-cream hover:bg-parchment/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-plum">
                          {rec.id}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                            STATUS_BADGE_STYLES[rec.status]
                          }`}
                        >
                          {rec.status}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-charcoal break-words">
                        {rec.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <EvidenceBadge record={rec} />
                        <span className="text-umber">
                          Brief: <strong>{rec.briefSectionLabel}</strong>
                        </span>
                        <span className="text-umber">
                          Deliverable:{' '}
                          <strong>
                            {rec.deliverableLabels.length > 0
                              ? rec.deliverableLabels.join(', ')
                              : rec.deliverableApplicable
                                ? 'Unlinked'
                                : 'N/A'}
                          </strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* C. REQUIREMENT DETAIL VIEW */}
        <aside className="lg:col-span-5 bg-cream border border-umber/25 rounded-xl overflow-hidden min-w-0">
          <div className="px-5 py-4 bg-parchment/55 border-b border-umber/15 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-plum">
              Requirement detail &amp; mappings
            </h2>
            {selectedRecord && (
              <span className="font-mono text-xs font-semibold text-umber">
                {selectedRecord.id}
              </span>
            )}
          </div>

          {!selectedRecord ? (
            <div className="p-6 text-xs text-charcoal/70">
              Select any requirement row to inspect its original evidence, edit brief or
              deliverable mappings, and review its lifecycle history.
            </div>
          ) : (
            <div className="p-5 space-y-5 text-xs">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                      STATUS_BADGE_STYLES[selectedRecord.status]
                    }`}
                  >
                    {selectedRecord.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-parchment border border-umber/20 text-umber">
                    {selectedRecord.categoryLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cream border border-umber/20 text-charcoal/80">
                    {selectedRecord.reviewState === 'reviewed'
                      ? 'Reviewed'
                      : 'Not yet reviewed'}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-plum break-words">
                  {selectedRecord.title}
                </h3>
                <p className="text-charcoal/80 leading-relaxed break-words">
                  {selectedRecord.description}
                </p>
              </div>

              {/* Original Client Evidence */}
              <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-plum">
                    {selectedRecord.evidenceSourceLabel}
                  </span>
                  <EvidenceBadge record={selectedRecord} />
                </div>
                {selectedRecord.evidenceQuote ? (
                  <p className="italic text-plum break-words">
                    &ldquo;{selectedRecord.evidenceQuote}&rdquo;
                    {selectedRecord.evidenceStart !== null &&
                      selectedRecord.evidenceEnd !== null && (
                        <span className="font-mono not-italic text-[10px] text-umber ml-1.5">
                          (chars {selectedRecord.evidenceStart}–
                          {selectedRecord.evidenceEnd})
                        </span>
                      )}
                  </p>
                ) : (
                  <p className="text-charcoal/70 italic">
                    No verbatim quote in original message.
                  </p>
                )}
                <p className="text-[11px] text-charcoal/75 break-words">
                  {selectedRecord.evidenceStatusNote}
                </p>
              </div>

              {/* Related Clarification Question(s) */}
              <div className="p-3.5 rounded-lg bg-parchment/30 border border-umber/15 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-plum flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                    <span>Related clarification questions</span>
                  </span>
                  {selectedRecord.clarificationQuestionIds.length > 0 && (
                    <button
                      type="button"
                      onClick={onGoToQuestions}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-plum hover:text-terracotta"
                    >
                      <span>Open Questions</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {selectedRecord.clarificationQuestionIds.length === 0 ? (
                  <p className="text-charcoal/70 italic">None</p>
                ) : (
                  <p className="font-mono text-plum">
                    {selectedRecord.clarificationQuestionIds.join(', ')}
                  </p>
                )}
              </div>

              {/* Brief Section Mapping (User-Editable) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`trace-brief-${selectedRecord.id}`}
                    className="font-semibold text-plum"
                  >
                    Mapped Project Brief section
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onResetOverride(selectedRecord.id)}
                      className="text-[11px] text-umber hover:text-plum underline underline-offset-2"
                    >
                      Reset auto
                    </button>
                    <button
                      type="button"
                      onClick={onGoToBrief}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-plum hover:text-terracotta"
                    >
                      <span>Open Brief</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <select
                  id={`trace-brief-${selectedRecord.id}`}
                  value={selectedRecord.briefSectionKey ?? ''}
                  onChange={(e) =>
                    onUpdateOverride(selectedRecord.id, {
                      briefSectionKey: e.target.value ? e.target.value : null,
                    })
                  }
                  className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                >
                  <option value="">Needs mapping (unmapped)</option>
                  {selectableBriefFields.map((bf) => (
                    <option key={bf.key} value={bf.key}>
                      {bf.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Deliverables Mapping (User-Editable) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-plum">
                    Linked deliverables ({selectedRecord.deliverableIds.length})
                  </span>
                  {!selectedRecord.deliverableApplicable && (
                    <span className="text-[10px] text-umber">
                      Optional for {selectedRecord.categoryLabel}
                    </span>
                  )}
                </div>

                {confirmedDeliverables.length === 0 ? (
                  <p className="text-charcoal/70 italic">
                    No confirmed deliverables available to link yet.
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-36 overflow-y-auto editorial-scroll pr-1">
                    {confirmedDeliverables.map((d) => {
                      const checked = selectedRecord.deliverableIds.includes(d.id);
                      return (
                        <li key={d.id}>
                          <label className="flex items-start gap-2 p-2 rounded bg-parchment/35 border border-umber/15 cursor-pointer hover:bg-parchment/60">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const nextIds = checked
                                  ? selectedRecord.deliverableIds.filter(
                                      (id) => id !== d.id
                                    )
                                  : [...selectedRecord.deliverableIds, d.id];
                                onUpdateOverride(selectedRecord.id, {
                                  deliverableIds: nextIds,
                                });
                              }}
                              className="mt-0.5 accent-plum"
                            />
                            <span className="text-charcoal break-words">
                              {d.text}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Related Accepted Scope Changes */}
              <div className="p-3.5 rounded-lg bg-parchment/30 border border-umber/15 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-plum flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                    <span>Accepted scope changes</span>
                  </span>
                  <button
                    type="button"
                    onClick={onGoToScopeChanges}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-plum hover:text-terracotta"
                  >
                    <span>Scope Changes</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
                {selectedRecord.acceptedScopeChangeIds.length === 0 &&
                !selectedRecord.supersedesRequirementId ? (
                  <p className="text-charcoal/70 italic">
                    Not modified by accepted scope changes.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {selectedRecord.acceptedScopeChangeIds.length > 0 && (
                      <p className="font-mono text-plum">
                        Linked changes:{' '}
                        {selectedRecord.acceptedScopeChangeIds.join(', ')}
                      </p>
                    )}
                    {selectedRecord.supersedesRequirementId && (
                      <p className="text-umber">
                        Supersedes:{' '}
                        <span className="font-mono font-semibold">
                          {selectedRecord.supersedesRequirementId}
                        </span>
                      </p>
                    )}
                    {selectedRecord.supersededByChangeId && (
                      <p className="text-umber">
                        Superseded by:{' '}
                        <span className="font-mono font-semibold">
                          {selectedRecord.supersededByChangeId}
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Review Status & Note */}
              <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-plum">Freelancer review</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverride(selectedRecord.id, {
                        reviewState:
                          selectedRecord.reviewState === 'reviewed'
                            ? 'unreviewed'
                            : 'reviewed',
                        reviewedAt:
                          selectedRecord.reviewState === 'reviewed'
                            ? null
                            : new Date().toISOString(),
                      })
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-md text-xs font-medium transition-colors ${
                      selectedRecord.reviewState === 'reviewed'
                        ? 'border border-umber/30 bg-cream text-umber hover:bg-parchment'
                        : 'bg-plum text-cream hover:bg-plum/90'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {selectedRecord.reviewState === 'reviewed'
                        ? 'Reopen review'
                        : 'Mark as reviewed'}
                    </span>
                  </button>
                </div>

                <input
                  type="text"
                  aria-label={`Review note for ${selectedRecord.id}`}
                  value={selectedRecord.reviewNote}
                  onChange={(e) =>
                    onUpdateOverride(
                      selectedRecord.id,
                      { reviewNote: e.target.value },
                      false
                    )
                  }
                  placeholder="Optional traceability review note..."
                  className="w-full px-3 py-1.5 min-h-[34px] rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                />
              </div>

              {/* Version History & Requirement Lifecycle History */}
              <div className="pt-2 border-t border-umber/15 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-plum flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                    <span>Requirement history</span>
                  </span>
                  {selectedRecord.relevantVersionLabels.length > 0 && (
                    <span className="font-mono text-[10px] text-umber">
                      Versions: {selectedRecord.relevantVersionLabels.join(', ')}
                    </span>
                  )}
                </div>
                <ol className="space-y-1.5 border-l border-umber/25 pl-3">
                  {selectedRecord.history.map((h, idx) => (
                    <li key={idx} className="space-y-0.5 break-words">
                      <p className="font-semibold text-plum">
                        {h.event}
                        {h.timestamp && (
                          <span className="font-mono text-[10px] text-umber font-normal ml-1.5">
                            ({new Date(h.timestamp).toLocaleString()})
                          </span>
                        )}
                      </p>
                      <p className="text-charcoal/80">{h.detail}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}