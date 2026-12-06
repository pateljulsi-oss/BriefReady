import { AlertTriangle, BookmarkCheck, CheckCircle2, Save } from 'lucide-react';
import type { AnalyzeResponse } from '../types/analysis';

export type ReviewTab = 'findings' | 'questions' | 'brief';

interface AnalysisSubBarProps {
  analysis: AnalyzeResponse;
  activeTab: ReviewTab;
  questionCount: number;
  openQuestionCount?: number;
  highPriorityCount: number;
  resolvedCategoryCount?: number;
  hasUnsavedChanges?: boolean;
  savedDraftAt?: string | null;
  onSaveDraft?: () => void;
  onSelectTab: (tab: ReviewTab) => void;
}

export default function AnalysisSubBar({
  analysis,
  activeTab,
  questionCount,
  openQuestionCount,
  highPriorityCount,
  resolvedCategoryCount,
  hasUnsavedChanges = false,
  savedDraftAt = null,
  onSaveDraft,
  onSelectTab,
}: AnalysisSubBarProps) {
  const findingsCount =
    analysis.confirmed.length + analysis.unclear.length + analysis.missing.length;
  const { total_quotes, verified_quotes } = analysis.evidence_stats;
  const allQuotesVerified = total_quotes === 0 || verified_quotes === total_quotes;

  const shownResolved =
    resolvedCategoryCount ?? analysis.completeness.resolved_count;
  const shownOpenQuestions = openQuestionCount ?? questionCount;

  return (
    <div className="bg-parchment/95 border-b border-umber/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[46px] py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => onSelectTab('findings')}
            className={`pb-1 text-[13px] border-b-2 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
              activeTab === 'findings'
                ? 'border-plum text-plum font-semibold'
                : 'border-transparent text-charcoal/70 font-medium hover:text-plum'
            }`}
          >
            Findings <span className="font-mono text-xs ml-1 text-umber">{findingsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('questions')}
            className={`pb-1 text-[13px] border-b-2 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
              activeTab === 'questions'
                ? 'border-plum text-plum font-semibold'
                : 'border-transparent text-charcoal/70 font-medium hover:text-plum'
            }`}
          >
            Questions{' '}
            <span className="font-mono text-xs ml-1 text-umber">
              {shownOpenQuestions} open / {questionCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('brief')}
            className={`pb-1 text-[13px] border-b-2 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
              activeTab === 'brief'
                ? 'border-plum text-plum font-semibold'
                : 'border-transparent text-charcoal/70 font-medium hover:text-plum'
            }`}
          >
            Brief &amp; checklist
          </button>
        </div>

        {/* Summary Metrics, Verification Proof, and Browser Save Control */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-charcoal/80">
          <span>
            <strong className="text-plum font-semibold">
              {shownResolved} of {analysis.completeness.total_count}
            </strong>{' '}
            categories settled
          </span>
          <span className="text-umber/35" aria-hidden="true">
            &middot;
          </span>
          <span>
            <strong className="text-terracotta font-semibold">{highPriorityCount}</strong>{' '}
            high-priority open
          </span>

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium ${
              allQuotesVerified
                ? 'bg-cream border-plum/20 text-plum'
                : 'bg-muted-rose/40 border-terracotta/40 text-umber'
            }`}
          >
            {allQuotesVerified ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-plum" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-terracotta" />
            )}
            <span>
              {verified_quotes}/{total_quotes} quotes verified
            </span>
          </div>

          {onSaveDraft && (
            <button
              type="button"
              onClick={onSaveDraft}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
                hasUnsavedChanges
                  ? 'bg-terracotta text-cream border-terracotta hover:bg-umber'
                  : savedDraftAt
                    ? 'bg-cream border-plum/25 text-plum'
                    : 'bg-cream border-umber/25 text-umber hover:bg-parchment'
              }`}
            >
              {!hasUnsavedChanges && savedDraftAt ? (
                <>
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>Saved locally</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{hasUnsavedChanges ? 'Save draft (unsaved)' : 'Save draft'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Operational Warnings Banner */}
      {analysis.warnings.length > 0 && (
        <div className="bg-muted-rose/35 border-t border-terracotta/30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-start gap-2 text-xs text-charcoal">
            <AlertTriangle className="w-4 h-4 text-terracotta shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {analysis.warnings.map((warning, idx) => (
                <p key={idx}>{warning}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}