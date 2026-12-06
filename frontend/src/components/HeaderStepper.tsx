import { Check, RotateCcw } from 'lucide-react';
import type { AppStep } from '../types/analysis';

interface HeaderStepperProps {
  currentStep: AppStep;
  hasResult: boolean;
  isDemo: boolean;
  modeLabel?: string;
  onSelectStep: (step: AppStep) => void;
  onNewRequest: () => void;
}

const STEPS: { id: AppStep; label: string }[] = [
  { id: 'paste', label: 'Paste' },
  { id: 'review', label: 'Review' },
  { id: 'copy', label: 'Copy' },
];

function BriefReadyMark() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill="#40263B" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="6.25"
        stroke="#E8C5B7"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      {/* Left: ambiguous dashed fragments */}
      <path
        d="M6.5 11.5H12"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <path
        d="M6.5 16H11"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <path
        d="M6.5 20.5H12"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      {/* Center editorial rule */}
      <path
        d="M15.5 8V24"
        stroke="#FFF9F1"
        strokeOpacity="0.28"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      {/* Right: clear verified brief lines + terracotta confirmation bar */}
      <path
        d="M19 11.5H25.5"
        stroke="#FFF9F1"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 16H24"
        stroke="#FFF9F1"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 20.5H25.5"
        stroke="#C65D3B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function HeaderStepper({
  currentStep,
  hasResult,
  isDemo,
  modeLabel,
  onSelectStep,
  onNewRequest,
}: HeaderStepperProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <header className="bg-cream border-b border-umber/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand Mark + Wordmark */}
        <button
          type="button"
          onClick={() => onSelectStep('paste')}
          className="flex items-center gap-2.5 text-left rounded-md pr-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
        >
          <BriefReadyMark />
          <span className="font-serif text-[21px] font-semibold tracking-[-0.02em] text-plum leading-none">
            Brief<span className="text-terracotta">Ready</span>
          </span>
        </button>

        {/* Connected Progress Rail (Desktop) */}
        <nav aria-label="Workflow progress" className="hidden md:flex items-center">
          {STEPS.map((step, index) => {
            const isActive = step.id === currentStep;
            const isCompleted = hasResult && index < currentIndex;
            const canClick = step.id === 'paste' || hasResult;
            const connectorDone = hasResult && index < currentIndex;

            return (
              <div key={step.id} className="flex items-center">
                <button
                  type="button"
                  disabled={!canClick}
                  onClick={() => canClick && onSelectStep(step.id)}
                  className={`relative h-16 px-2.5 flex items-center gap-2 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
                    isActive
                      ? 'text-plum font-semibold'
                      : isCompleted
                        ? 'text-plum/85 font-medium hover:text-plum'
                        : canClick
                          ? 'text-charcoal/70 font-medium hover:text-plum'
                          : 'text-charcoal/35 font-normal cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono transition-colors ${
                      isCompleted
                        ? 'bg-plum text-cream'
                        : isActive
                          ? 'bg-terracotta text-cream ring-4 ring-terracotta/15 font-semibold'
                          : canClick
                            ? 'border border-umber/40 text-umber bg-parchment/60'
                            : 'border border-umber/25 text-charcoal/35 bg-transparent'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3 h-3 stroke-[2.5]" /> : index + 1}
                  </span>
                  <span>{step.label}</span>

                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-2 right-2 h-[2px] bg-terracotta rounded-t"
                    />
                  )}
                </button>

                {index < STEPS.length - 1 && (
                  <div
                    aria-hidden="true"
                    className={`w-8 lg:w-12 h-[1.5px] mx-1 transition-colors ${
                      connectorDone ? 'bg-plum/70' : 'bg-umber/20'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </nav>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {hasResult && isDemo && (
            <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded border border-terracotta/30 bg-muted-rose/30 text-umber text-[11px] font-medium">
              {modeLabel || 'Demo mode'}
            </span>
          )}

          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded border border-umber/20 bg-parchment/60 text-umber text-[11px] font-medium">
            Draft – review before use
          </span>

          {hasResult && (
            <button
              type="button"
              onClick={onNewRequest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-plum/25 bg-cream hover:bg-parchment hover:border-plum/45 text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
            >
              <RotateCcw className="w-3.5 h-3.5 text-umber" />
              <span>New request</span>
            </button>
          )}
        </div>
      </div>

      {/* Connected Progress Bar (Mobile) */}
      <div className="md:hidden border-t border-umber/15 px-4 py-2 bg-parchment/55 flex items-center justify-between gap-2">
        {STEPS.map((step, index) => {
          const isActive = step.id === currentStep;
          const isCompleted = hasResult && index < currentIndex;
          const canClick = step.id === 'paste' || hasResult;

          return (
            <div key={step.id} className="flex items-center flex-1 last:flex-none">
              <button
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onSelectStep(step.id)}
                className={`flex items-center gap-1.5 text-xs py-0.5 rounded focus:outline-none ${
                  isActive
                    ? 'text-plum font-semibold'
                    : isCompleted
                      ? 'text-plum/85 font-medium'
                      : canClick
                        ? 'text-charcoal/70'
                        : 'text-charcoal/35'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-mono ${
                    isCompleted
                      ? 'bg-plum text-cream'
                      : isActive
                        ? 'bg-terracotta text-cream font-semibold'
                        : 'border border-umber/35 text-umber/75'
                  }`}
                >
                  {isCompleted ? <Check className="w-2.5 h-2.5" /> : index + 1}
                </span>
                <span>{step.label}</span>
              </button>
              {index < STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`flex-1 h-px mx-2 ${
                    isCompleted ? 'bg-plum/60' : 'bg-umber/20'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </header>
  );
}