import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  History,
  Info,
  Loader2,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import type {
  ApprovalHistoryEntry,
  ApprovalState,
  ApprovalStatus,
  ChangeRequestDocument,
  ChangeRequestRevision,
  DetectedScopeChange,
  EffortUnit,
  ImpactMetricDisplay,
  ScopeImpactAssessment,
} from '../types/analysis';
import {
  ALLOWED_APPROVAL_TRANSITIONS,
  APPROVAL_STATUS_LABELS,
} from '../utils/scopeImpact';

interface ScopeImpactPanelProps {
  acceptedChanges: DetectedScopeChange[];
  changeRequestDoc: ChangeRequestDocument;
  assessment: ScopeImpactAssessment;
  briefHints: {
    projectOverviewHint: string | null;
    confirmedConstraintHint: string | null;
    confirmedDeadlineHint: string | null;
    confirmedDeadlineReference?: string | null;
    suggestedCurrency: string | null;
  };
  approvalState: ApprovalState;
  approvalHistory: ApprovalHistoryEntry[];
  changeRequestVersions: ChangeRequestRevision[];
  hasUnsavedRevisionChanges?: boolean;
  latestApprovedEvent?: ApprovalHistoryEntry | null;
  isExportingPdf: boolean;
  exportError: string | null;
  actionNotice: string | null;
  approvalError: string | null;
  onUpdateAssessment: (next: ScopeImpactAssessment) => void;
  onSaveRevision: (revisionNote: string) => void;
  onExportPdf: () => void;
  onTransitionApproval: (
    nextStatus: ApprovalStatus,
    approvalDate: string,
    approvalNotes: string
  ) => void;
  onGoToScopeChanges: () => void;
}

const APPROVAL_BADGE_STYLES: Record<ApprovalStatus, string> = {
  draft: 'bg-parchment text-umber border-umber/35',
  awaiting_client_approval: 'bg-muted-rose/45 text-umber border-terracotta/45',
  approved: 'bg-plum text-cream border-plum',
  rejected: 'bg-terracotta text-cream border-terracotta',
  revision_requested: 'bg-terracotta/15 text-umber border-terracotta/45',
};

const CURRENCY_PRESETS = ['', 'INR', 'USD', 'EUR', 'GBP', '₹', '$', '€', '£'];

function SourceBadge({
  source,
  label,
}: {
  source: ImpactMetricDisplay['source'];
  label: string;
}) {
  const style =
    source === 'system_calculated'
      ? 'bg-plum/10 text-plum border-plum/25'
      : source === 'user_entered'
        ? 'bg-parchment text-umber border-umber/25'
        : 'bg-parchment/50 text-charcoal/65 border-dashed border-umber/30';

  return (
    <span
      className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border ${style}`}
    >
      {label}
    </span>
  );
}

export default function ScopeImpactPanel({
  acceptedChanges,
  changeRequestDoc,
  assessment,
  briefHints,
  approvalState,
  approvalHistory,
  changeRequestVersions,
  hasUnsavedRevisionChanges = false,
  latestApprovedEvent = null,
  isExportingPdf,
  exportError,
  actionNotice,
  approvalError,
  onUpdateAssessment,
  onSaveRevision,
  onExportPdf,
  onTransitionApproval,
  onGoToScopeChanges,
}: ScopeImpactPanelProps) {
  const [revisionNote, setRevisionNote] = useState('');
  const [approvalDateDraft, setApprovalDateDraft] = useState(
    approvalState.approvalDate || ''
  );
  const [approvalNotesDraft, setApprovalNotesDraft] = useState(
    approvalState.approvalNotes || ''
  );
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);

  useEffect(() => {
    setApprovalDateDraft(approvalState.approvalDate || '');
    setApprovalNotesDraft(approvalState.approvalNotes || '');
  }, [
    approvalState.status,
    approvalState.approvalDate,
    approvalState.approvalNotes,
  ]);

  const { impact } = changeRequestDoc;
  const hasAcceptedChanges = acceptedChanges.length > 0;
  const effectiveStatus = changeRequestDoc.approvalStatus;
  const allowedNextStatuses = ALLOWED_APPROVAL_TRANSITIONS[approvalState.status];
  const latestRevision =
    changeRequestVersions.length > 0
      ? changeRequestVersions[changeRequestVersions.length - 1]
      : null;

  const canSubmitForApproval = Boolean(latestRevision) && !hasUnsavedRevisionChanges;

  const updateField = <K extends keyof ScopeImpactAssessment>(
    key: K,
    value: ScopeImpactAssessment[K]
  ) => {
    onUpdateAssessment({
      ...assessment,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  if (!hasAcceptedChanges) {
    return (
      <main
        role="tabpanel"
        id="panel-impact"
        aria-labelledby="tab-impact"
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6"
      >
        <div className="bg-cream border border-umber/25 rounded-xl p-8 max-w-2xl mx-auto text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-parchment border border-umber/25 text-plum flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5 text-terracotta" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-plum">
            Scope Impact Analysis &amp; Client Approval
          </h1>
          <p className="text-xs sm:text-sm text-charcoal/80 leading-relaxed">
            No accepted scope changes are available yet. Only changes you explicitly
            accept in <strong>Scope Changes</strong> can enter an impact assessment or
            change request—rejected, pending, and unresolved items stay excluded.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToScopeChanges}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-md bg-terracotta hover:bg-umber text-cream text-xs sm:text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              <span>Review Scope Changes</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      role="tabpanel"
      id="panel-impact"
      aria-labelledby="tab-impact"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      {actionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="px-4 py-2.5 rounded-lg border border-plum/25 bg-cream text-xs text-plum font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-lg border border-terracotta/45 bg-muted-rose/35 text-xs text-charcoal flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      {latestApprovedEvent && !changeRequestDoc.isClientApproved && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg border border-terracotta/45 bg-muted-rose/35 text-xs text-charcoal flex items-start gap-2"
        >
          <AlertTriangle
            className="w-4 h-4 text-terracotta shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-plum">
              New approval cycle required
            </p>
            <p className="mt-0.5 text-charcoal/85">
              Previously approved:{' '}
              <strong>
                {latestApprovedEvent.changeRequestVersionLabel || 'Earlier revision'}
              </strong>{' '}
              ({latestApprovedEvent.approvalDate || 'date recorded'}). Because scope
              changes or estimates changed, the current working request is{' '}
              <strong>{APPROVAL_STATUS_LABELS[effectiveStatus]}</strong>—save a new
              Change Request revision and record a new client approval.
            </p>
          </div>
        </div>
      )}

      {/* A. IMPACT SUMMARY */}
      <section
        aria-label="Impact summary"
        className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-umber/15">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-umber">
              Impact Summary &middot; Deterministic Calculation
            </p>
            <h1 className="mt-0.5 text-lg font-semibold text-plum">
              Scope Impact Analysis
            </h1>
          </div>
          <span
            className={`text-[11px] font-semibold uppercase px-2.5 py-1 rounded border ${
              APPROVAL_BADGE_STYLES[effectiveStatus]
            }`}
          >
            {APPROVAL_STATUS_LABELS[effectiveStatus]}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-1">
            <p className="text-[11px] font-medium text-umber">Accepted changes</p>
            <p className="text-lg font-semibold font-mono text-plum">
              {acceptedChanges.length}
            </p>
            <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border bg-parchment text-umber border-umber/25">
              Accepted by freelancer
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-1">
            <p className="text-[11px] font-medium text-umber">Additional effort</p>
            <p className="text-base font-semibold text-charcoal break-words">
              {impact.additionalEffort.formattedValue}
            </p>
            <SourceBadge
              source={impact.additionalEffort.source}
              label={impact.additionalEffort.sourceLabel}
            />
          </div>

          <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-1">
            <p className="text-[11px] font-medium text-umber">Additional cost</p>
            <p className="text-base font-semibold text-charcoal break-words">
              {impact.additionalCost.formattedValue}
            </p>
            <SourceBadge
              source={impact.additionalCost.source}
              label={impact.additionalCost.sourceLabel}
            />
          </div>

          <div className="p-3.5 rounded-lg bg-parchment/60 border border-plum/25 space-y-1">
            <p className="text-[11px] font-medium text-plum">Revised budget</p>
            <p className="text-base font-semibold text-plum break-words">
              {impact.revisedBudget.formattedValue}
            </p>
            <SourceBadge
              source={impact.revisedBudget.source}
              label={impact.revisedBudget.sourceLabel}
            />
          </div>

          <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/20 space-y-1.5">
            <p className="text-[11px] font-medium text-umber">Deadline impact</p>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-charcoal break-words">
                Orig: {impact.originalDeadline.value}
              </p>
              <SourceBadge
                source={impact.originalDeadline.source}
                label={impact.originalDeadline.sourceLabel}
              />
            </div>
            <div className="space-y-0.5 pt-1 border-t border-umber/10">
              <p className="text-xs font-semibold text-plum break-words">
                Rev: {impact.revisedDeadline.value}
              </p>
              <SourceBadge
                source={impact.revisedDeadline.source}
                label={impact.revisedDeadline.sourceLabel}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: B. Assessment Form + D. Approval Tracker */}
        <div className="lg:col-span-5 space-y-6">
          {/* B. ASSESSMENT FORM */}
          <section className="bg-cream border border-umber/25 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-parchment/55 border-b border-umber/15">
              <h2 className="text-sm font-semibold text-plum">
                Impact assessment form
              </h2>
              <p className="text-[11px] text-charcoal/75 mt-0.5">
                All fields are optional. Empty fields remain &ldquo;Not provided&rdquo;—nothing
                is guessed or invented.
              </p>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="impact-project-name" className="font-medium text-charcoal">
                    Project name
                  </label>
                  {briefHints.projectOverviewHint && !assessment.projectName.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        updateField('projectName', briefHints.projectOverviewHint || '')
                      }
                      className="text-[11px] text-plum font-medium underline underline-offset-2 hover:text-terracotta"
                    >
                      Use brief overview
                    </button>
                  )}
                </div>
                <input
                  id="impact-project-name"
                  type="text"
                  value={assessment.projectName}
                  onChange={(e) => updateField('projectName', e.target.value)}
                  placeholder="Enter project name (optional)"
                  className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="impact-currency-select" className="font-medium text-charcoal">
                      Currency
                    </label>
                    {briefHints.suggestedCurrency &&
                      assessment.currency !== briefHints.suggestedCurrency && (
                        <button
                          type="button"
                          onClick={() =>
                            updateField('currency', briefHints.suggestedCurrency || '')
                          }
                          className="text-[11px] text-plum font-medium underline underline-offset-2 hover:text-terracotta"
                        >
                          Use {briefHints.suggestedCurrency}
                        </button>
                      )}
                  </div>
                  <select
                    id="impact-currency-select"
                    value={
                      CURRENCY_PRESETS.includes(assessment.currency)
                        ? assessment.currency
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        updateField('currency', e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  >
                    <option value="">Not specified</option>
                    <option value="INR">INR</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="₹">₹</option>
                    <option value="$">$</option>
                    <option value="€">€</option>
                    <option value="£">£</option>
                    <option value="__custom__">Custom code...</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="impact-currency-custom" className="block font-medium text-charcoal mb-1">
                    Custom currency code/symbol
                  </label>
                  <input
                    id="impact-currency-custom"
                    type="text"
                    maxLength={16}
                    value={assessment.currency}
                    onChange={(e) => updateField('currency', e.target.value)}
                    placeholder="e.g., INR, CAD, $"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                </div>
              </div>

              {briefHints.confirmedConstraintHint && (
                <p className="p-2.5 rounded bg-parchment/60 border border-umber/20 text-[11px] text-charcoal/80">
                  <strong className="text-plum">Confirmed constraint in brief (reference):</strong>{' '}
                  {briefHints.confirmedConstraintHint}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="impact-original-budget" className="block font-medium text-charcoal mb-1">
                    Original budget (freelancer-entered)
                  </label>
                  <input
                    id="impact-original-budget"
                    type="text"
                    inputMode="decimal"
                    value={assessment.originalBudgetInput}
                    onChange={(e) => updateField('originalBudgetInput', e.target.value)}
                    placeholder="e.g., 25000"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                  {impact.errors.originalBudgetInput && (
                    <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                      {impact.errors.originalBudgetInput}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="impact-additional-cost" className="block font-medium text-charcoal mb-1">
                    Additional cost (freelancer-entered)
                  </label>
                  <input
                    id="impact-additional-cost"
                    type="text"
                    inputMode="decimal"
                    value={assessment.additionalCostInput}
                    onChange={(e) => updateField('additionalCostInput', e.target.value)}
                    placeholder="e.g., 5000"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                  {impact.errors.additionalCostInput && (
                    <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                      {impact.errors.additionalCostInput}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="impact-effort-unit" className="block font-medium text-charcoal mb-1">
                    Effort unit
                  </label>
                  <select
                    id="impact-effort-unit"
                    value={assessment.effortUnit}
                    onChange={(e) =>
                      updateField('effortUnit', e.target.value as EffortUnit)
                    }
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  >
                    <option value="working_days">Working days</option>
                    <option value="hours">Hours</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="impact-original-effort" className="block font-medium text-charcoal mb-1">
                    Original effort
                  </label>
                  <input
                    id="impact-original-effort"
                    type="text"
                    inputMode="decimal"
                    value={assessment.originalEffortInput}
                    onChange={(e) => updateField('originalEffortInput', e.target.value)}
                    placeholder="e.g., 30"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                  {impact.errors.originalEffortInput && (
                    <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                      {impact.errors.originalEffortInput}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="impact-additional-effort" className="block font-medium text-charcoal mb-1">
                    Additional effort
                  </label>
                  <input
                    id="impact-additional-effort"
                    type="text"
                    inputMode="decimal"
                    value={assessment.additionalEffortInput}
                    onChange={(e) => updateField('additionalEffortInput', e.target.value)}
                    placeholder="e.g., 5"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                  {impact.errors.additionalEffortInput && (
                    <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                      {impact.errors.additionalEffortInput}
                    </p>
                  )}
                </div>
              </div>

              {briefHints.confirmedDeadlineReference && (
                <p className="p-2.5 rounded bg-parchment/60 border border-umber/20 text-[11px] text-charcoal/80">
                  <strong className="text-plum">Confirmed timeline in brief (reference):</strong>{' '}
                  {briefHints.confirmedDeadlineReference}
                </p>
              )}

              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="impact-original-deadline" className="font-medium text-charcoal">
                        Original deadline (manual date)
                      </label>
                      {briefHints.confirmedDeadlineHint &&
                        !assessment.originalDeadlineInput.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'originalDeadlineInput',
                                briefHints.confirmedDeadlineHint || ''
                              )
                            }
                            className="text-[11px] text-plum font-medium underline underline-offset-2 hover:text-terracotta"
                          >
                            Use brief date
                          </button>
                        )}
                    </div>
                    <input
                      id="impact-original-deadline"
                      type="text"
                      aria-invalid={Boolean(impact.errors.originalDeadlineInput)}
                      value={assessment.originalDeadlineInput}
                      onChange={(e) => updateField('originalDeadlineInput', e.target.value)}
                      placeholder="e.g., May 10, 2027"
                      className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                    />
                    {impact.errors.originalDeadlineInput && (
                      <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                        {impact.errors.originalDeadlineInput}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="impact-revised-deadline" className="block font-medium text-charcoal mb-1">
                      Revised deadline (manual date)
                    </label>
                    <input
                      id="impact-revised-deadline"
                      type="text"
                      aria-invalid={Boolean(impact.errors.revisedDeadlineInput)}
                      value={assessment.revisedDeadlineInput}
                      onChange={(e) => updateField('revisedDeadlineInput', e.target.value)}
                      placeholder="e.g., August 15, 2027"
                      className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                    />
                    {impact.errors.revisedDeadlineInput && (
                      <p role="alert" className="mt-1 text-[11px] text-terracotta font-medium">
                        {impact.errors.revisedDeadlineInput}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-charcoal/70">
                  Manual calendar dates only (e.g., May 10, 2027 or 2027-05-10). BriefReady
                  never auto-calculates deadlines from effort estimates.
                </p>
              </div>

              <div>
                <label htmlFor="impact-dependencies" className="block font-medium text-charcoal mb-1">
                  Additional resources or dependencies
                </label>
                <textarea
                  id="impact-dependencies"
                  rows={2}
                  value={assessment.resourcesOrDependencies}
                  onChange={(e) => updateField('resourcesOrDependencies', e.target.value)}
                  placeholder="Optional third-party accounts, client sign-off, assets, or API credentials..."
                  className="w-full p-2.5 rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum resize-y"
                />
              </div>

              <div>
                <label htmlFor="impact-notes" className="block font-medium text-charcoal mb-1">
                  Notes and assumptions
                </label>
                <textarea
                  id="impact-notes"
                  rows={2}
                  value={assessment.notesAndAssumptions}
                  onChange={(e) => updateField('notesAndAssumptions', e.target.value)}
                  placeholder="Optional scope boundaries or estimate assumptions..."
                  className="w-full p-2.5 rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum resize-y"
                />
              </div>
            </div>
          </section>

          {/* D. APPROVAL TRACKER */}
          <section className="bg-cream border border-umber/25 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-parchment/55 border-b border-umber/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-plum">
                <ClipboardCheck className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold">Client approval tracker</h2>
              </div>
              <span
                className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                  APPROVAL_BADGE_STYLES[effectiveStatus]
                }`}
              >
                {APPROVAL_STATUS_LABELS[effectiveStatus]}
              </span>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="p-2.5 rounded bg-parchment/60 border border-umber/20 text-[11px] text-charcoal/80 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-umber shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Manual status log only—not an electronic signature or legally binding
                  approval. Generating or exporting a document never marks it approved.
                </span>
              </p>

              {!canSubmitForApproval && (
                <p className="p-2.5 rounded bg-muted-rose/30 border border-terracotta/35 text-[11px] text-umber font-medium">
                  {!latestRevision
                    ? 'Save a Change Request revision (CR-v1) before submitting for or recording client approval.'
                    : `Working scope or estimates changed after ${latestRevision.label}. Save a new Change Request revision before submitting for client approval.`}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="approval-date-input" className="block font-medium text-charcoal mb-1">
                    Client decision date (required for Approved)
                  </label>
                  <input
                    id="approval-date-input"
                    type="date"
                    value={approvalDateDraft}
                    onChange={(e) => setApprovalDateDraft(e.target.value)}
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                </div>
                <div>
                  <label htmlFor="approval-notes-input" className="block font-medium text-charcoal mb-1">
                    Approval / client response notes
                  </label>
                  <input
                    id="approval-notes-input"
                    type="text"
                    value={approvalNotesDraft}
                    onChange={(e) => setApprovalNotesDraft(e.target.value)}
                    placeholder="e.g., Confirmed by email on Dec 14"
                    className="w-full px-3 py-2 min-h-[38px] rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                  />
                </div>
              </div>

              {approvalError && (
                <p
                  role="alert"
                  className="p-2.5 rounded bg-muted-rose/35 border border-terracotta/40 text-[11px] text-umber font-medium flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{approvalError}</span>
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-umber">
                  Available manual status transitions
                  {latestRevision ? ` (target revision: ${latestRevision.label})` : ''}:
                </p>
                <div className="flex flex-wrap gap-2">
                  {allowedNextStatuses.map((nextStatus) => {
                    const requiresCurrentRevision =
                      nextStatus === 'awaiting_client_approval' ||
                      nextStatus === 'approved';
                    const isDisabled =
                      requiresCurrentRevision && !canSubmitForApproval;
                    const isPrimary =
                      nextStatus === 'awaiting_client_approval' ||
                      nextStatus === 'approved';
                    return (
                      <button
                        key={nextStatus}
                        type="button"
                        disabled={isDisabled}
                        onClick={() =>
                          onTransitionApproval(
                            nextStatus,
                            approvalDateDraft,
                            approvalNotesDraft
                          )
                        }
                        className={`px-3 py-2 min-h-[36px] rounded-md text-xs font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                          isPrimary
                            ? 'bg-plum hover:bg-plum/90 text-cream'
                            : 'border border-umber/30 bg-cream hover:bg-parchment text-charcoal'
                        }`}
                      >
                        {APPROVAL_STATUS_LABELS[nextStatus]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Append-only Approval History */}
              <div className="pt-3 border-t border-umber/15 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-plum flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                    <span>Approval history (append-only)</span>
                  </span>
                  <span className="font-mono text-[11px] text-umber">
                    {approvalHistory.length} event(s)
                  </span>
                </div>
                {approvalHistory.length === 0 ? (
                  <p className="text-[11px] text-charcoal/70 italic">
                    No status transitions recorded yet. Currently Draft.
                  </p>
                ) : (
                  <ol className="space-y-1.5 max-h-48 overflow-y-auto editorial-scroll pr-1">
                    {[...approvalHistory].reverse().map((entry) => (
                      <li
                        key={entry.id}
                        className="p-2.5 rounded bg-parchment/50 border border-umber/15 text-[11px] space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-plum">
                            {APPROVAL_STATUS_LABELS[entry.fromStatus]} &rarr;{' '}
                            {APPROVAL_STATUS_LABELS[entry.toStatus]}
                          </span>
                          <span className="font-mono text-[10px] text-umber">
                            {entry.changeRequestVersionLabel || 'Unlinked'}
                          </span>
                        </div>
                        <p className="text-charcoal/70">
                          Recorded {new Date(entry.timestamp).toLocaleString()}
                          {entry.approvalDate ? ` · Decision date: ${entry.approvalDate}` : ''}
                        </p>
                        {entry.notes && (
                          <p className="text-charcoal break-words">Notes: {entry.notes}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: C. Change Request Document Preview & Revisions */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-cream border border-umber/25 rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 sm:px-7 py-5 bg-parchment/60 border-b border-umber/20 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-umber">
                  Change Request Document
                  {latestRevision && !hasUnsavedRevisionChanges
                    ? ` · ${latestRevision.label}`
                    : ' · Working Draft (unsaved revision)'}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-plum">
                  {changeRequestDoc.projectName}
                </h2>
                <p className="mt-0.5 text-[11px] text-charcoal/75">
                  Created {new Date(changeRequestDoc.createdAt).toLocaleString()} &middot;{' '}
                  {changeRequestDoc.approvalNotice}
                </p>
              </div>

              <button
                type="button"
                disabled={isExportingPdf || !impact.isValid || !hasAcceptedChanges}
                onClick={onExportPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-terracotta hover:bg-umber disabled:opacity-50 text-cream text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isExportingPdf ? 'Generating PDF...' : 'Export Change Request PDF'}</span>
              </button>
            </div>

            <div className="p-5 sm:p-7 space-y-6 text-xs">
              <div className="p-3.5 rounded-lg bg-parchment/55 border border-umber/20 flex flex-col sm:flex-row gap-2 sm:items-center">
                <input
                  type="text"
                  aria-label="Change request revision note"
                  value={revisionNote}
                  onChange={(e) => setRevisionNote(e.target.value)}
                  placeholder="Optional revision note (e.g., Added admin dashboard estimate)..."
                  className="flex-1 min-w-0 px-3 py-2 min-h-[36px] rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                />
                <button
                  type="button"
                  disabled={!impact.isValid}
                  onClick={() => {
                    onSaveRevision(revisionNote);
                    setRevisionNote('');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded bg-plum hover:bg-plum/90 disabled:opacity-45 text-cream font-medium shrink-0"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save Change Request Revision</span>
                </button>
              </div>

              {/* 1. Original vs Revised Scope */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-parchment/40 border border-umber/20 space-y-2">
                  <h3 className="font-semibold text-plum">
                    Original approved scope ({changeRequestDoc.originalApprovedScope.length})
                  </h3>
                  {changeRequestDoc.originalApprovedScope.length === 0 ? (
                    <p className="text-charcoal/70 italic">Not provided</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {changeRequestDoc.originalApprovedScope.map((item) => (
                        <li key={item.id} className="text-charcoal break-words">
                          <span className="font-mono text-plum mr-1.5">{item.id}</span>
                          {item.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-parchment/40 border border-terracotta/30 space-y-2">
                  <h3 className="font-semibold text-terracotta">
                    Newly accepted changes ({changeRequestDoc.newlyAcceptedChanges.length})
                  </h3>
                  <ul className="space-y-2">
                    {changeRequestDoc.newlyAcceptedChanges.map((ch) => (
                      <li key={ch.id} className="space-y-0.5 break-words">
                        <p className="font-semibold text-charcoal">
                          <span className="font-mono text-plum mr-1.5">{ch.id}</span>
                          {ch.title}
                        </p>
                        <p className="italic text-plum/85">
                          Quote: &ldquo;{ch.evidence.quote}&rdquo;{' '}
                          <span className="font-mono not-italic text-[10px] text-umber">
                            (chars {ch.evidence.start}–{ch.evidence.end})
                          </span>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* 2. Original vs Revised Deliverables */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-parchment/30 border border-umber/20 space-y-2">
                  <h3 className="font-semibold text-plum">
                    Original deliverables ({changeRequestDoc.originalDeliverables.length})
                  </h3>
                  {changeRequestDoc.originalDeliverables.length === 0 ? (
                    <p className="text-charcoal/70 italic">Not provided</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-charcoal">
                      {changeRequestDoc.originalDeliverables.map((d) => (
                        <li key={d.id} className="break-words">{d.text}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-parchment/30 border border-plum/25 space-y-2">
                  <h3 className="font-semibold text-plum">
                    Revised deliverables ({changeRequestDoc.revisedDeliverables.length})
                  </h3>
                  {changeRequestDoc.revisedDeliverables.length === 0 ? (
                    <p className="text-charcoal/70 italic">Not provided</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-charcoal">
                      {changeRequestDoc.revisedDeliverables.map((d) => (
                        <li key={d.id} className="break-words">{d.text}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* 3. Budget, Effort & Timeline Breakdown */}
              <div className="border border-umber/20 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-plum text-cream text-[11px]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Impact dimension</th>
                      <th className="px-3 py-2 font-semibold">Value</th>
                      <th className="px-3 py-2 font-semibold">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-umber/15 bg-cream">
                    {[
                      impact.originalBudget,
                      impact.additionalCost,
                      impact.revisedBudget,
                      impact.originalEffort,
                      impact.additionalEffort,
                      impact.revisedEffort,
                    ].map((metric) => (
                      <tr key={metric.label}>
                        <td className="px-3 py-2 font-medium text-charcoal">{metric.label}</td>
                        <td className="px-3 py-2 font-semibold text-plum break-words">
                          {metric.formattedValue}
                        </td>
                        <td className="px-3 py-2">
                          <SourceBadge source={metric.source} label={metric.sourceLabel} />
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td className="px-3 py-2 font-medium text-charcoal">Original deadline</td>
                      <td className="px-3 py-2 text-charcoal break-words">
                        {impact.originalDeadline.value}
                      </td>
                      <td className="px-3 py-2">
                        <SourceBadge
                          source={impact.originalDeadline.source}
                          label={impact.originalDeadline.sourceLabel}
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-charcoal">Revised deadline</td>
                      <td className="px-3 py-2 font-semibold text-plum break-words">
                        {impact.revisedDeadline.value}
                      </td>
                      <td className="px-3 py-2">
                        <SourceBadge
                          source={impact.revisedDeadline.source}
                          label={impact.revisedDeadline.sourceLabel}
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 4. Dependencies, Assumptions & Unresolved Clarifications */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg bg-parchment/35 border border-umber/15 space-y-1">
                  <h3 className="font-semibold text-plum">Dependencies &amp; resources</h3>
                  <p className="text-charcoal/85 whitespace-pre-wrap break-words">
                    {changeRequestDoc.resourcesOrDependencies}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-parchment/35 border border-umber/15 space-y-1">
                  <h3 className="font-semibold text-plum">Notes &amp; assumptions</h3>
                  <p className="text-charcoal/85 whitespace-pre-wrap break-words">
                    {changeRequestDoc.notesAndAssumptions}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-parchment/45 border border-dashed border-umber/35 space-y-1.5">
                <h3 className="font-semibold text-umber">
                  Items still requiring clarification (
                  {changeRequestDoc.itemsRequiringClarification.length})
                </h3>
                {changeRequestDoc.itemsRequiringClarification.length === 0 ? (
                  <p className="text-charcoal/70 italic">None</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-charcoal/85">
                    {changeRequestDoc.itemsRequiringClarification.map((item, idx) => (
                      <li key={idx} className="break-words">{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Change Request Revisions History (Append-only) */}
          <section className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-umber/15">
              <h2 className="text-sm font-semibold text-plum">
                Saved change request revisions (append-only)
              </h2>
              <span className="font-mono text-xs text-umber">
                {changeRequestVersions.length} revision(s)
              </span>
            </div>

            {changeRequestVersions.length === 0 ? (
              <p className="text-xs text-charcoal/70">
                No change request revisions saved yet. Click{' '}
                <strong>Save Change Request Revision</strong> above to preserve a
                timestamped snapshot before sending to the client.
              </p>
            ) : (
              <ul className="divide-y divide-umber/15 text-xs">
                {[...changeRequestVersions].reverse().map((rev) => {
                  const isExpanded = selectedRevisionId === rev.id;
                  const revApproved = approvalHistory.find(
                    (e) =>
                      e.changeRequestVersionId === rev.id &&
                      e.toStatus === 'approved'
                  );
                  return (
                    <li key={rev.id} className="py-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-plum">
                              {rev.label}
                            </span>
                            <span className="font-medium text-charcoal">
                              {rev.revisionNote}
                            </span>
                            {revApproved && (
                              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                                Approved {revApproved.approvalDate}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-umber mt-0.5">
                            {new Date(rev.createdAt).toLocaleString()} &middot;{' '}
                            {rev.document.newlyAcceptedChanges.length} change(s) &middot;
                            Revised budget: {rev.document.impact.revisedBudget.formattedValue}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedRevisionId(isExpanded ? null : rev.id)
                          }
                          className="px-2.5 py-1 min-h-[32px] rounded border border-umber/25 bg-parchment/50 hover:bg-parchment text-plum text-[11px] font-medium"
                        >
                          {isExpanded ? 'Hide details' : 'Inspect'}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="p-3 rounded bg-parchment/50 border border-umber/15 text-[11px] space-y-1">
                          <p>
                            <strong>Changes:</strong>{' '}
                            {rev.document.newlyAcceptedChanges
                              .map((c) => `${c.id} (${c.title})`)
                              .join('; ')}
                          </p>
                          <p>
                            <strong>Additional cost:</strong>{' '}
                            {rev.document.impact.additionalCost.formattedValue} |{' '}
                            <strong>Additional effort:</strong>{' '}
                            {rev.document.impact.additionalEffort.formattedValue}
                          </p>
                          <p>
                            <strong>Deadlines:</strong> Original:{' '}
                            {rev.document.impact.originalDeadline.value} &rarr; Revised:{' '}
                            {rev.document.impact.revisedDeadline.value}
                          </p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}