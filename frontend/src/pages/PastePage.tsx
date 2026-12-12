import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  History,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';

export const SAMPLE_CLIENT_REQUEST =
  "Hi, I need a modern website for my consulting business. It should show our services and let clients book consultations online. I'll send you the copy and images. Need it ASAP, before our Q3 launch.";

const MAX_CHARS = 6000;

const STAGE_STEPS = [
  { id: 'connecting', label: 'Request submitted' },
  { id: 'preparing', label: 'Backend analysis started' },
  { id: 'calling_model', label: 'AI extraction in progress' },
  { id: 'verifying', label: 'Evidence verification & brief prep' },
] as const;

interface PastePageProps {
  requestText: string;
  isLoading: boolean;
  progressStage?: string | null;
  progressMessage?: string | null;
  elapsedSeconds?: number;
  errorMessage: string | null;
  lastWasDemo?: boolean;
  savedDraftAt?: string | null;
  onChangeText: (value: string) => void;
  onAnalyze: (useDemo?: boolean) => void;
  onCancelAnalyze?: () => void;
  onTryDemo?: () => void;
  onLoadSample: () => void;
  onClear: () => void;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}

export default function PastePage({
  requestText,
  isLoading,
  progressStage = null,
  progressMessage,
  elapsedSeconds = 0,
  errorMessage,
  lastWasDemo = false,
  savedDraftAt,
  onChangeText,
  onAnalyze,
  onCancelAnalyze,
  onTryDemo,
  onLoadSample,
  onClear,
  onResumeDraft,
  onDiscardDraft,
}: PastePageProps) {
  const charCount = requestText.length;
  const isOverLimit = charCount > MAX_CHARS;
  const isEmpty = requestText.trim().length === 0;

  const activeStageIndex = Math.max(
    0,
    STAGE_STEPS.findIndex((s) => s.id === progressStage)
  );

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Saved Browser Draft Banner */}
      {savedDraftAt && onResumeDraft && onDiscardDraft && (
        <div className="mb-6 p-4 rounded-xl bg-cream border border-plum/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-charcoal">
            <History className="w-4 h-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-plum">
                Saved browser draft available
              </p>
              <p className="text-charcoal/75 mt-0.5">
                Stored locally in this browser on {new Date(savedDraftAt).toLocaleString()}
                . Local browser drafts are not cloud-synchronised.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={onResumeDraft}
              className="px-3.5 py-2 min-h-[38px] rounded-md bg-plum hover:bg-plum/90 disabled:opacity-45 text-cream text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              Resume draft
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={onDiscardDraft}
              className="px-3 py-2 min-h-[38px] rounded-md border border-umber/30 text-umber hover:text-charcoal disabled:opacity-45 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Workspace Intake Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Input Card */}
        <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl overflow-hidden">
          <div className="px-5 sm:px-6 py-3.5 bg-parchment/55 border-b border-umber/15 flex items-center justify-between gap-3">
            <div>
              <h1 className="text-sm font-semibold text-plum">
                Analyse a client request
              </h1>
              <p className="text-xs text-charcoal/70 mt-0.5">
                Paste the message exactly as the client sent it.
              </p>
            </div>
            <span
              className={`font-mono text-[11px] px-2.5 py-1 rounded border shrink-0 ${
                isOverLimit
                  ? 'bg-muted-rose/50 border-terracotta/50 text-terracotta font-semibold'
                  : 'bg-cream border-umber/20 text-umber'
              }`}
            >
              {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <label
              htmlFor="client-request-input"
              className="block text-xs font-medium text-charcoal/80 mb-2"
            >
              Client email, chat message, or project notes
            </label>
            <div className="border border-umber/25 rounded-lg bg-parchment/25 focus-within:border-plum focus-within:bg-cream focus-within:ring-2 focus-within:ring-plum/15 transition-all">
              <textarea
                id="client-request-input"
                rows={10}
                disabled={isLoading}
                aria-invalid={isOverLimit}
                value={requestText}
                onChange={(e) => onChangeText(e.target.value)}
                placeholder="Paste any client request (website, e-commerce store, booking system, dashboard, mobile app, internal tool)..."
                className="w-full bg-transparent p-4 sm:p-5 text-[15px] leading-relaxed text-charcoal placeholder:text-charcoal/45 disabled:opacity-75 focus:outline-none resize-y"
              />
            </div>

            {isOverLimit && (
              <p
                role="alert"
                className="mt-2.5 text-xs text-umber font-medium flex items-center gap-1.5"
              >
                <AlertCircle className="w-3.5 h-3.5 text-terracotta shrink-0" aria-hidden="true" />
                <span>
                  Request exceeds the {MAX_CHARS.toLocaleString()}-character limit by{' '}
                  {(charCount - MAX_CHARS).toLocaleString()} character(s). Shorten the
                  message before analyzing.
                </span>
              </p>
            )}

            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="mt-4 p-4 rounded-lg border border-plum/25 bg-parchment/75 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-plum">
                    <Loader2
                      className="w-4 h-4 animate-spin text-terracotta shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        {progressMessage || 'Analyzing request...'}
                      </p>
                      <p className="text-[11px] text-charcoal/75 mt-0.5">
                        Elapsed: <span className="font-mono">{elapsedSeconds.toFixed(1)}s</span>{' '}
                        &middot; Live backend status stream
                      </p>
                    </div>
                  </div>
                  {onCancelAnalyze && (
                    <button
                      type="button"
                      onClick={onCancelAnalyze}
                      className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded border border-umber/30 bg-cream hover:bg-parchment text-xs text-umber font-medium shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>

                <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-umber/15 text-[11px]">
                  {STAGE_STEPS.map((step, idx) => {
                    const isDone = idx < activeStageIndex;
                    const isActive = idx === activeStageIndex;
                    return (
                      <li
                        key={step.id}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded ${
                          isActive
                            ? 'bg-cream border border-plum/25 text-plum font-semibold'
                            : isDone
                              ? 'text-plum/85'
                              : 'text-charcoal/55'
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0" aria-hidden="true" />
                        ) : isActive ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin text-terracotta shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-umber/40 shrink-0" aria-hidden="true" />
                        )}
                        <span>{step.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 p-4 rounded-lg border border-terracotta/40 bg-muted-rose/35 text-charcoal text-xs sm:text-sm space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold text-plum">Analysis could not be completed</p>
                    <p className="text-xs text-charcoal/85 leading-relaxed">{errorMessage}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {!isEmpty && !isOverLimit && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onAnalyze(lastWasDemo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded bg-plum hover:bg-plum/90 text-cream text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                  {!lastWasDemo && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => (onTryDemo ? onTryDemo() : onAnalyze(true))}
                      className="px-3 py-1.5 min-h-[36px] rounded border border-plum/30 bg-cream hover:bg-parchment text-plum text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                    >
                      Try Demo mode instead
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isLoading || isEmpty || isOverLimit}
                  onClick={() => onAnalyze(false)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-md bg-terracotta hover:bg-umber disabled:opacity-45 disabled:cursor-not-allowed text-cream text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <span>Analyze request</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={onLoadSample}
                  className="px-3.5 py-2.5 min-h-[44px] rounded-md border border-umber/30 bg-cream hover:bg-parchment disabled:opacity-45 text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  Use sample request
                </button>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => (onTryDemo ? onTryDemo() : onAnalyze(true))}
                  title="Preview the built-in deterministic sample without calling Gemini"
                  className="py-2 text-xs font-medium text-umber hover:text-plum underline underline-offset-4 disabled:opacity-40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 rounded"
                >
                  Demo mode
                </button>

                <button
                  type="button"
                  disabled={isLoading || isEmpty}
                  onClick={onClear}
                  className="py-2 text-xs font-medium text-umber hover:text-charcoal disabled:opacity-35 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 rounded"
                >
                  Clear
                </button>
              </div>
            </div>

            <p className="mt-5 pt-4 border-t border-umber/15 text-xs text-charcoal/70 leading-relaxed">
              BriefReady checks wording against the pasted text, but may still miss
              context. All outputs remain drafts for human review.
            </p>
          </div>
        </section>

        {/* Right: Quick Workspace Reference */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-plum">
              How findings are classified
            </h2>

            <div className="mt-4 space-y-4">
              <div className="pb-3.5 border-b border-umber/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-plum text-cream">
                    Confirmed
                  </span>
                  <span className="text-[11px] text-umber">Quote + claim verified</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Explicitly stated without interpretation and verified against the
                  original request. Highlighted with a{' '}
                  <span className="border-b-2 border-plum font-medium text-plum">
                    solid line
                  </span>
                  .
                </p>
              </div>

              <div className="pb-3.5 border-b border-umber/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded border border-terracotta/40 bg-parchment text-terracotta">
                    Unclear
                  </span>
                  <span className="text-[11px] text-umber">Needs clarification</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Ambiguous wording or unverified claims. Highlighted with a{' '}
                  <span className="border-b-2 border-dotted border-terracotta font-medium text-umber">
                    dotted line
                  </span>{' '}
                  so you can ask the client.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded border border-dashed border-umber/45 bg-parchment/50 text-charcoal">
                    Missing
                  </span>
                  <span className="text-[11px] text-umber">9-category slots</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Unaddressed decisions across scope, content, constraints, workflow, and
                  acceptance—marked <strong>&ldquo;To be confirmed&rdquo;</strong> in the brief.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
            <div className="flex items-center gap-2 text-plum">
              <ShieldAlert className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold">Before you paste</h2>
            </div>

            <div className="mt-3 space-y-2.5 text-xs text-charcoal/80 leading-relaxed">
              <p>
                <strong className="text-charcoal">External AI processing.</strong>{' '}
                Live analysis sends pasted text to the configured Gemini API. Do not
                paste passwords, API keys, or confidential personal data.
              </p>
              <div className="pt-2.5 border-t border-umber/15 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong className="text-charcoal">Browser-local drafts only.</strong>{' '}
                  Requests are not saved in a server database. Optional saved drafts stay
                  only in this browser&apos;s local storage.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}