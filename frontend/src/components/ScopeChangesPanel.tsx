import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  GitBranch,
  Info,
  Loader2,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DetectedScopeChange,
  ScopeBaselineItem,
  ScopeChangeSessionState,
  ScopeChangeType,
  ScopeReviewStatus,
} from '../types/analysis';
import { MAX_SCOPE_MESSAGE_CHARS, validateScopeMessage } from '../utils/scopeChanges';
import { getAcceptedScopeChangeRecords } from '../utils/scopeImpact';

interface ScopeChangesPanelProps {
  baselineItems: ScopeBaselineItem[];
  scopeSession: ScopeChangeSessionState;
  isComparing: boolean;
  errorMessage: string | null;
  actionNotice: string | null;
  onChangeNewMessage: (value: string) => void;
  onCompare: () => void;
  onClearResults: () => void;
  onAcceptChange: (change: DetectedScopeChange) => void;
  onRejectChange: (change: DetectedScopeChange) => void;
  onKeepForClarification: (change: DetectedScopeChange) => void;
  onGoToBrief: () => void;
  onGoToQuestions: () => void;
  onGoToImpact?: () => void;
}

const CHANGE_TYPE_META: Record<
  ScopeChangeType,
  { label: string; badgeClass: string; borderClass: string }
> = {
  added: {
    label: 'Added requirement',
    badgeClass: 'bg-plum text-cream border-plum',
    borderClass: 'border-plum/30',
  },
  changed: {
    label: 'Changed requirement',
    badgeClass: 'bg-terracotta/15 text-umber border-terracotta/45',
    borderClass: 'border-terracotta/40',
  },
  conflict: {
    label: 'Conflict',
    badgeClass: 'bg-terracotta text-cream border-terracotta',
    borderClass: 'border-terracotta/60',
  },
  potential_removal: {
    label: 'Potential removal',
    badgeClass: 'bg-muted-rose/55 text-umber border-umber/35',
    borderClass: 'border-dashed border-umber/45',
  },
  needs_review: {
    label: 'Needs review',
    badgeClass: 'bg-parchment text-umber border-terracotta/40',
    borderClass: 'border-terracotta/35',
  },
};

const REVIEW_STATUS_META: Record<
  ScopeReviewStatus,
  { label: string; style: string }
> = {
  pending: {
    label: 'Pending human review',
    style: 'bg-parchment text-umber border-umber/30',
  },
  accepted: {
    label: 'Accepted into brief',
    style: 'bg-plum text-cream border-plum',
  },
  rejected: {
    label: 'Rejected (scope unchanged)',
    style: 'bg-parchment/70 text-charcoal/70 border-umber/25',
  },
  kept_for_clarification: {
    label: 'Kept for clarification (unresolved)',
    style: 'bg-muted-rose/45 text-umber border-terracotta/40',
  },
};

export default function ScopeChangesPanel({
  baselineItems,
  scopeSession,
  isComparing,
  errorMessage,
  actionNotice,
  onChangeNewMessage,
  onCompare,
  onClearResults,
  onAcceptChange,
  onRejectChange,
  onKeepForClarification,
  onGoToBrief,
  onGoToQuestions,
  onGoToImpact,
}: ScopeChangesPanelProps) {
  const { newMessage, result, reviewDecisions } = scopeSession;
  const charCount = newMessage.length;
  const isOverLimit = charCount > MAX_SCOPE_MESSAGE_CHARS;
  const validationIssue = newMessage.length > 0 ? validateScopeMessage(newMessage) : null;
  const hasBaseline = baselineItems.length > 0;
  const canSubmit =
    hasBaseline && !isComparing && validateScopeMessage(newMessage) === null;

  const changes = result?.changes ?? [];
  const unchangedMatches = result?.unchanged_matches ?? [];
  const pendingCount = changes.filter(
    (c) => (reviewDecisions[c.id] ?? 'pending') === 'pending'
  ).length;
  const acceptedInResultCount = changes.filter(
    (c) => reviewDecisions[c.id] === 'accepted'
  ).length;
  const totalAcceptedCount = getAcceptedScopeChangeRecords(scopeSession).length;

  return (
    <main
      role="tabpanel"
      id="panel-scope"
      aria-labelledby="tab-scope"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Established Scope Baseline + New Client Message Input */}
        <section className="lg:col-span-5 space-y-5">
          <div className="bg-cream border border-umber/25 rounded-xl overflow-hidden">
            <div className="px-5 py-4 bg-parchment/55 border-b border-umber/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-plum">
                <GitBranch className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
                <h1 className="text-sm font-semibold">Scope Change Detection</h1>
              </div>
              <span
                className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                  isOverLimit
                    ? 'bg-muted-rose/50 border-terracotta/50 text-terracotta font-semibold'
                    : 'bg-cream border-umber/20 text-umber'
                }`}
              >
                {charCount.toLocaleString()} / {MAX_SCOPE_MESSAGE_CHARS.toLocaleString()}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-charcoal/80 leading-relaxed">
                Paste a follow-up message from the client to compare it against your
                established project scope. Every detected change requires your review
                before updating the brief or checklist.
              </p>

              {!hasBaseline && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-muted-rose/35 border border-terracotta/35 text-xs text-charcoal space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 text-terracotta shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                      <strong>No confirmed baseline scope yet.</strong> Confirm at least
                      one requirement, clarification answer, or brief field before
                      comparing a new client message.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToQuestions}
                    className="inline-flex items-center gap-1 text-plum font-semibold hover:text-terracotta"
                  >
                    <span>Confirm decisions in Questions</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="scope-new-message-input"
                  className="block text-xs font-medium text-charcoal/85 mb-1.5"
                >
                  New client follow-up message
                </label>
                <div className="border border-umber/25 rounded-lg bg-parchment/25 focus-within:border-plum focus-within:bg-cream focus-within:ring-2 focus-within:ring-plum/15 transition-all">
                  <textarea
                    id="scope-new-message-input"
                    rows={6}
                    disabled={isComparing}
                    aria-invalid={isOverLimit}
                    value={newMessage}
                    onChange={(e) => onChangeNewMessage(e.target.value)}
                    placeholder="Example: Can we also add an admin dashboard, move the launch date to August 15, 2027, and remove the blog page?"
                    className="w-full bg-transparent p-3.5 text-sm leading-relaxed text-charcoal placeholder:text-charcoal/45 disabled:opacity-70 focus:outline-none resize-y"
                  />
                </div>

                {validationIssue && newMessage.trim().length > 0 && (
                  <p className="mt-2 text-xs text-umber font-medium flex items-start gap-1.5">
                    <AlertCircle
                      className="w-3.5 h-3.5 text-terracotta shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{validationIssue}</span>
                  </p>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg border border-terracotta/45 bg-muted-rose/35 text-xs text-charcoal flex items-start gap-2"
                >
                  <AlertCircle
                    className="w-4 h-4 text-terracotta shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={onCompare}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-md bg-terracotta hover:bg-umber disabled:opacity-45 disabled:cursor-not-allowed text-cream text-xs sm:text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  {isComparing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Comparing scope...</span>
                    </>
                  ) : (
                    <>
                      <span>Compare with baseline</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>

                {(newMessage.length > 0 || result !== null) && (
                  <button
                    type="button"
                    disabled={isComparing}
                    onClick={onClearResults}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-md border border-umber/25 text-xs font-medium text-umber hover:text-charcoal hover:bg-parchment/60 disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Current Baseline Scope Readout */}
          <div className="bg-cream border border-umber/25 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-umber/15">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-plum">
                Established scope baseline
              </h2>
              <span className="font-mono text-xs text-umber">
                {baselineItems.length} item(s)
              </span>
            </div>

            {baselineItems.length === 0 ? (
              <p className="mt-3 text-xs text-charcoal/70 leading-relaxed">
                Confirmed requirements, confirmed question answers, and confirmed brief
                entries appear here automatically.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto editorial-scroll pr-1">
                {baselineItems.map((item) => (
                  <li
                    key={item.id}
                    className="px-3 py-2 rounded-lg bg-parchment/45 border border-umber/15 text-xs flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-plum">
                          {item.id}
                        </span>
                        <span className="font-medium text-charcoal break-words">
                          {item.title}
                        </span>
                      </div>
                      {item.quote && (
                        <p className="mt-0.5 text-[11px] italic text-plum/85 break-words">
                          &ldquo;{item.quote}&rdquo;
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-cream border border-umber/20 text-umber shrink-0">
                      {item.category_label}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Comparison Results & Human Review */}
        <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl flex flex-col overflow-hidden">
          <div className="px-5 sm:px-6 py-4 bg-parchment/55 border-b border-umber/15 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-plum">
                Detected changes &amp; human review
              </h2>
              <p className="text-xs text-charcoal/70 mt-0.5">
                {result
                  ? result.summary
                  : 'Run a comparison to inspect additions, modifications, conflicts, and removals.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {result && changes.length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-cream border border-umber/25 text-umber font-mono">
                    {pendingCount} pending
                  </span>
                  <span className="px-2 py-0.5 rounded bg-plum text-cream font-mono">
                    {acceptedInResultCount} accepted
                  </span>
                </div>
              )}
              {onGoToImpact && (
                <button
                  type="button"
                  disabled={totalAcceptedCount === 0}
                  onClick={onGoToImpact}
                  title={
                    totalAcceptedCount === 0
                      ? 'Accept at least one scope change to assess impact'
                      : 'Assess effort, cost, and timeline impact of accepted changes'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md bg-terracotta hover:bg-umber disabled:opacity-45 disabled:cursor-not-allowed text-cream text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Assess Project Impact</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {actionNotice && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 rounded-lg bg-parchment/80 border border-plum/25 text-xs text-plum font-medium flex flex-wrap items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{actionNotice}</span>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {onGoToImpact && totalAcceptedCount > 0 && (
                    <button
                      type="button"
                      onClick={onGoToImpact}
                      className="inline-flex items-center gap-1 font-semibold text-terracotta underline underline-offset-4 hover:text-umber"
                    >
                      <span>Assess Project Impact</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onGoToBrief}
                    className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 hover:text-terracotta"
                  >
                    <span>View Brief &amp; Checklist</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {isComparing && (
              <div
                role="status"
                aria-live="polite"
                className="p-6 rounded-lg border border-plum/20 bg-parchment/50 flex items-center gap-3 text-xs text-plum"
              >
                <Loader2 className="w-4 h-4 animate-spin text-terracotta shrink-0" aria-hidden="true" />
                <span>
                  Comparing new client message against {baselineItems.length} baseline
                  scope item(s)...
                </span>
              </div>
            )}

            {!isComparing && !result && (
              <div className="py-10 px-5 text-center border border-dashed border-umber/30 rounded-lg space-y-2">
                <p className="text-sm font-medium text-plum">
                  No scope comparison run yet
                </p>
                <p className="text-xs text-charcoal/70 max-w-md mx-auto leading-relaxed">
                  Paste a follow-up message on the left and click{' '}
                  <strong>Compare with baseline</strong>. Absent requirements are never
                  treated as removals unless explicitly requested by the client.
                </p>
              </div>
            )}

            {!isComparing && result && result.warnings.length > 0 && (
              <div className="p-3.5 rounded-lg bg-muted-rose/30 border border-terracotta/35 text-xs text-charcoal space-y-1">
                {result.warnings.map((w, idx) => (
                  <p key={idx} className="flex items-start gap-2">
                    <Info className="w-4 h-4 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {!isComparing && result && changes.length === 0 && (
              <div className="p-5 rounded-lg border border-plum/25 bg-parchment/45 space-y-2">
                <div className="flex items-center gap-2 text-plum text-sm font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>No scope changes detected</span>
                </div>
                <p className="text-xs text-charcoal/80 leading-relaxed">
                  This message does not introduce new requirements, edits, conflicts, or
                  removals beyond your established baseline scope.
                </p>
              </div>
            )}

            {!isComparing && changes.length > 0 && (
              <div className="space-y-4">
                {changes.map((change) => {
                  const typeMeta = CHANGE_TYPE_META[change.change_type];
                  const status: ScopeReviewStatus =
                    reviewDecisions[change.id] ?? 'pending';
                  const statusMeta = REVIEW_STATUS_META[status];
                  const isAccepted = status === 'accepted';
                  const isRejected = status === 'rejected';
                  const isKept = status === 'kept_for_clarification';

                  return (
                    <article
                      key={change.id}
                      className={`p-4 rounded-xl border bg-parchment/25 space-y-3 ${typeMeta.borderClass}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-plum">
                            {change.id}
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.label}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-cream border border-umber/20 text-umber">
                            {change.category_label}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${statusMeta.style}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-charcoal break-words">
                          {change.title}
                        </h3>
                        <p className="mt-1 text-xs text-charcoal/80 leading-relaxed break-words">
                          {change.description}
                        </p>
                      </div>

                      <div className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-plum">
                            Evidence from new client message
                          </span>
                          <span className="font-mono text-[11px] text-umber">
                            chars {change.evidence.start}–{change.evidence.end}
                          </span>
                        </div>
                        <p className="italic text-plum break-words">
                          &ldquo;{change.evidence.quote}&rdquo;
                        </p>
                        {change.related_baseline_title && (
                          <p className="pt-1 border-t border-umber/15 text-charcoal/85 break-words">
                            <span className="font-semibold text-umber">
                              Related existing scope
                              {change.related_baseline_id
                                ? ` (${change.related_baseline_id})`
                                : ''}
                              :{' '}
                            </span>
                            {change.related_baseline_title}
                          </p>
                        )}
                        <p className="text-charcoal/75 break-words">
                          <span className="font-semibold text-charcoal">Reason: </span>
                          {change.reason}
                        </p>
                      </div>

                      {!change.can_accept_as_confirmed && (
                        <p className="text-[11px] text-umber font-medium flex items-start gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            Tentative, exploratory, or directive wording cannot be
                            accepted as confirmed scope. Keep it for clarification or
                            reject it.
                          </span>
                        </p>
                      )}

                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        {change.can_accept_as_confirmed && (
                          <button
                            type="button"
                            disabled={isAccepted}
                            onClick={() => onAcceptChange(change)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md bg-plum hover:bg-plum/90 disabled:opacity-45 disabled:cursor-not-allowed text-cream text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isAccepted ? 'Accepted' : 'Accept change'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isAccepted || isKept}
                          onClick={() => onKeepForClarification(change)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md border border-plum/30 bg-cream hover:bg-parchment disabled:opacity-45 disabled:cursor-not-allowed text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                        >
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {isKept ? 'Kept for clarification' : 'Keep for clarification'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={isAccepted || isRejected}
                          onClick={() => onRejectChange(change)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md border border-umber/30 bg-cream hover:bg-muted-rose/40 disabled:opacity-45 disabled:cursor-not-allowed text-umber text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isRejected ? 'Rejected' : 'Reject change'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {!isComparing && unchangedMatches.length > 0 && (
              <div className="pt-4 border-t border-umber/15 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-plum">
                  Unchanged / matching existing requirements ({unchangedMatches.length})
                </h3>
                <ul className="space-y-2">
                  {unchangedMatches.map((match, idx) => (
                    <li
                      key={`${match.related_baseline_id}-${idx}`}
                      className="p-3 rounded-lg bg-parchment/55 border border-plum/20 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-plum">
                          {match.related_baseline_id}
                        </span>
                        <span className="font-semibold text-charcoal">
                          {match.related_baseline_title}
                        </span>
                      </div>
                      <p className="italic text-plum/85 break-words">
                        &ldquo;{match.quote}&rdquo;
                      </p>
                      <p className="text-charcoal/75 break-words">{match.note}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}