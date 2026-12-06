import {
  AlertCircle,
  ArrowRight,
  History,
  Loader2,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';

export const SAMPLE_CLIENT_REQUEST =
  "Hi, I need a modern website for my consulting business. It should show our services and let clients book consultations online. I'll send you the copy and images. Need it ASAP, before our Q3 launch.";

const MAX_CHARS = 6000;

interface PastePageProps {
  requestText: string;
  isLoading: boolean;
  progressMessage?: string | null;
  elapsedSeconds?: number;
  errorMessage: string | null;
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
  progressMessage,
  elapsedSeconds = 0,
  errorMessage,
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

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
      {/* Saved Browser Draft Banner */}
      {savedDraftAt && onResumeDraft && onDiscardDraft && (
        <div className="mb-6 p-3.5 rounded-lg bg-cream border border-plum/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-charcoal">
            <History className="w-4 h-4 text-plum shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-plum">
                Saved draft found in this browser
              </p>
              <p className="text-charcoal/75 mt-0.5">
                Saved locally on {new Date(savedDraftAt).toLocaleString()} (local browser
                storage only, not stored on a server).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={onResumeDraft}
              className="px-3.5 py-1.5 rounded-md bg-plum hover:bg-plum/90 disabled:opacity-45 text-cream text-xs font-medium transition-colors"
            >
              Resume draft
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={onDiscardDraft}
              className="px-3 py-1.5 rounded-md border border-umber/30 text-umber hover:text-charcoal disabled:opacity-45 text-xs font-medium transition-colors"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Concise Editorial Intro */}
      <div className="max-w-2xl mb-6">
        <h1 className="font-serif text-2xl sm:text-[32px] font-medium tracking-[-0.02em] text-plum leading-[1.2]">
          Turn vague client messages into verified project briefs.
        </h1>
        <p className="mt-2 text-sm text-charcoal/75 leading-relaxed">
          Separate what the client explicitly confirmed from ambiguous wording and
          unanswered decisions—backed word-for-word by their own message.
        </p>
      </div>

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left: Primary Focus — Paste Request */}
        <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl overflow-hidden">
          <div className="px-5 sm:px-6 py-3 bg-parchment/55 border-b border-umber/15 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-plum">
              Client request message
            </span>
            <span
              className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                isOverLimit
                  ? 'bg-muted-rose/50 border-terracotta/50 text-terracotta font-semibold'
                  : 'bg-cream border-umber/20 text-umber'
              }`}
            >
              {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <label htmlFor="client-request-input" className="sr-only">
              Client project request
            </label>
            <div className="border border-umber/25 rounded-lg bg-parchment/25 focus-within:border-plum focus-within:bg-cream focus-within:ring-2 focus-within:ring-plum/10 transition-all">
              <textarea
                id="client-request-input"
                rows={9}
                disabled={isLoading}
                value={requestText}
                onChange={(e) => onChangeText(e.target.value)}
                placeholder="Paste an email, chat message, or project request exactly as the client sent it..."
                className="w-full bg-transparent p-4 sm:p-5 font-serif text-[17px] leading-[1.7] text-charcoal placeholder:text-charcoal/40 disabled:opacity-75 focus:outline-none resize-y"
              />
              <div className="px-4 sm:px-5 py-2 border-t border-umber/15 flex items-center justify-between text-[11px] text-umber/85">
                <span>Plain text input &middot; Quotes verified verbatim</span>
                <span>English-first MVP</span>
              </div>
            </div>

            {/* Live Streamed Progress Panel */}
            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="mt-4 p-3.5 rounded-lg border border-plum/25 bg-parchment/70 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 text-xs text-plum">
                  <Loader2 className="w-4 h-4 animate-spin text-terracotta shrink-0" />
                  <div>
                    <p className="font-semibold">
                      {progressMessage || 'Analyzing request...'}
                    </p>
                    <p className="text-[11px] text-charcoal/70 mt-0.5">
                      Elapsed: <span className="font-mono">{elapsedSeconds.toFixed(1)}s</span>{' '}
                      &middot; Waiting for strict quote verification before displaying
                      findings
                    </p>
                  </div>
                </div>
                {onCancelAnalyze && (
                  <button
                    type="button"
                    onClick={onCancelAnalyze}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-umber/30 bg-cream hover:bg-parchment text-xs text-umber font-medium shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 p-3.5 rounded-lg border border-terracotta/40 bg-muted-rose/35 text-charcoal text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-terracotta shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Primary & Secondary Actions */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isLoading || isEmpty || isOverLimit}
                  onClick={() => onAnalyze(false)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-terracotta hover:bg-umber disabled:opacity-45 disabled:cursor-not-allowed text-cream text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <span>Analyze request</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={onLoadSample}
                  className="px-3.5 py-2.5 rounded-md border border-umber/30 bg-cream hover:bg-parchment disabled:opacity-45 text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
                >
                  Use sample request
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => (onTryDemo ? onTryDemo() : onAnalyze(true))}
                  title="Preview the built-in deterministic sample without calling Gemini"
                  className="text-xs font-medium text-umber hover:text-plum underline underline-offset-4 disabled:opacity-40 transition-colors"
                >
                  Demo mode
                </button>

                <button
                  type="button"
                  disabled={isLoading || isEmpty}
                  onClick={onClear}
                  className="text-xs font-medium text-umber hover:text-charcoal disabled:opacity-35 transition-colors"
                >
                  Clear
                </button>
              </div>
            </div>

            <p className="mt-5 pt-4 border-t border-umber/15 text-[11px] text-charcoal/70 leading-relaxed">
              BriefReady checks wording against the pasted text, but may still miss
              context. All outputs start as a draft for your review.
            </p>
          </div>
        </section>

        {/* Right: Scannable Classification Legend & Reassuring Privacy Note */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-plum">
              How BriefReady reads a request
            </h2>

            <div className="mt-4 space-y-4">
              <div className="pb-3.5 border-b border-umber/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded bg-plum text-cream">
                    Confirmed
                  </span>
                  <span className="text-[11px] text-umber">Exact quote required</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Stated plainly without interpretation. Highlighted with a{' '}
                  <span className="border-b-2 border-plum font-medium text-plum">
                    solid line
                  </span>{' '}
                  in the original text.
                </p>
                <p className="mt-1.5 font-serif italic text-sm text-plum">
                  &ldquo;let clients book consultations online&rdquo;
                </p>
              </div>

              <div className="pb-3.5 border-b border-umber/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded border border-terracotta/40 bg-parchment text-terracotta">
                    Unclear
                  </span>
                  <span className="text-[11px] text-umber">Needs clarification</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Subjective or ambiguous wording. Marked with a{' '}
                  <span className="border-b-2 border-dotted border-terracotta font-medium text-umber">
                    dotted line
                  </span>{' '}
                  alongside why it is unclear.
                </p>
                <p className="mt-1.5 font-serif italic text-sm text-terracotta">
                  &ldquo;modern&rdquo; &middot; &ldquo;ASAP&rdquo;
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded border border-dashed border-umber/45 bg-parchment/50 text-charcoal">
                    Missing
                  </span>
                  <span className="text-[11px] text-umber">8-category checklist</span>
                </div>
                <p className="text-xs text-charcoal/80 mt-2 leading-relaxed">
                  Not addressed at all. Surfaced as client questions and printed as{' '}
                  <strong>&ldquo;To be confirmed&rdquo;</strong> in the brief.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
            <div className="flex items-center gap-2 text-plum">
              <ShieldAlert className="w-4 h-4 text-terracotta shrink-0" />
              <h2 className="text-sm font-semibold">Privacy &amp; data handling</h2>
            </div>

            <div className="mt-3 space-y-2.5 text-xs text-charcoal/80 leading-relaxed">
              <p>
                <strong className="text-charcoal">External AI analysis.</strong>{' '}
                Clicking <em>Analyze request</em> sends your text to the configured
                Gemini API to extract requirements. Avoid pasting passwords,
                credentials, or sensitive personal data.
              </p>
              <div className="pt-2.5 border-t border-umber/15 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" />
                <p>
                  <strong className="text-charcoal">No server storage.</strong>{' '}
                  Requests are processed in memory with no accounts or database. Drafts
                  you choose to save stay only in this browser.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}