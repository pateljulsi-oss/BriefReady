import type { KeyboardEvent } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  GitBranch,
  HelpCircle,
  ListChecks,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type { AnalyzeResponse } from '../types/analysis';
import BriefReadyBrand from './BriefReadyMark';

export type WorkspaceTab =
  | 'findings'
  | 'questions'
  | 'brief'
  | 'scope'
  | 'impact'
  | 'traceability';
export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface WorkspaceHeaderProps {
  analysis: AnalyzeResponse | null;
  activeTab: WorkspaceTab;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  questionCount: number;
  openQuestionCount: number;
  resolvedCategoryCount: number;
  pendingScopeChangeCount?: number;
  acceptedScopeChangeCount?: number;
  traceabilityGapCount?: number;
  hasUnsavedChanges: boolean;
  savedDraftAt: string | null;
  autosaveStatus?: AutosaveStatus;
  storageError?: string | null;
  onGoHome: () => void;
  onNewAnalysis: () => void;
  onSaveDraft: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}

const TABS: WorkspaceTab[] = [
  'findings',
  'questions',
  'brief',
  'scope',
  'impact',
  'traceability',
];

function truncateSnippet(text: string, maxLen = 58): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, maxLen - 1)}…`;
}

export default function WorkspaceHeader({
  analysis,
  activeTab,
  confirmedCount,
  unclearCount,
  missingCount,
  questionCount,
  openQuestionCount,
  resolvedCategoryCount,
  pendingScopeChangeCount = 0,
  acceptedScopeChangeCount = 0,
  traceabilityGapCount = 0,
  hasUnsavedChanges,
  savedDraftAt,
  autosaveStatus = 'idle',
  storageError = null,
  onGoHome,
  onNewAnalysis,
  onSaveDraft,
  onSelectTab,
}: WorkspaceHeaderProps) {
  const totalFindings = confirmedCount + unclearCount + missingCount;
  const allQuotesVerified =
    !analysis ||
    analysis.evidence_stats.total_quotes === 0 ||
    analysis.evidence_stats.verified_quotes === analysis.evidence_stats.total_quotes;

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, current: WorkspaceTab) => {
    const idx = TABS.indexOf(current);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSelectTab(TABS[(idx + 1) % TABS.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSelectTab(TABS[(idx - 1 + TABS.length) % TABS.length]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSelectTab(TABS[0]);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSelectTab(TABS[TABS.length - 1]);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-cream border-b border-umber/20">
      {/* Row 1: Workspace Top Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[64px] py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onGoHome}
            className="rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
            aria-label="BriefReady Workspace — Return to homepage"
          >
            <BriefReadyBrand subtitle="Workspace" compactOnMobile />
          </button>

          {analysis && (
            <div className="hidden xl:flex items-center gap-2 pl-3 border-l border-umber/20 min-w-0 max-w-sm">
              <span className="text-[11px] font-medium text-umber shrink-0">
                Request:
              </span>
              <span className="text-xs text-charcoal/80 truncate">
                &ldquo;{truncateSnippet(analysis.original_request)}&rdquo;
              </span>
            </div>
          )}
        </div>

        {/* Status & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {autosaveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1 text-[11px] text-umber px-2 py-1 rounded bg-parchment/70 border border-umber/20">
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              <span>Saving…</span>
            </span>
          )}
          {autosaveStatus === 'saved' && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-plum px-2 py-1 rounded bg-parchment/60 border border-plum/15">
              <CheckCircle2 className="w-3 h-3 text-plum" aria-hidden="true" />
              <span>Autosaved locally</span>
            </span>
          )}
          {autosaveStatus === 'error' && (
            <span className="inline-flex items-center gap-1 text-[11px] text-terracotta font-medium px-2 py-1 rounded bg-muted-rose/45 border border-terracotta/40">
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              <span>Save failed</span>
            </span>
          )}

          {analysis ? (
            <>
              <span
                className={`hidden md:inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-medium ${
                  analysis.is_demo
                    ? 'bg-muted-rose/35 border-terracotta/35 text-umber'
                    : 'bg-parchment/70 border-plum/20 text-plum'
                }`}
              >
                {analysis.mode_label}
              </span>

              <button
                type="button"
                onClick={onSaveDraft}
                title="Save a named draft snapshot with full version history in this browser."
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md border text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  hasUnsavedChanges
                    ? 'bg-terracotta text-cream border-terracotta hover:bg-umber'
                    : savedDraftAt
                      ? 'bg-parchment/65 border-plum/25 text-plum'
                      : 'bg-cream border-umber/25 text-umber hover:bg-parchment'
                }`}
              >
                {!hasUnsavedChanges && savedDraftAt ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Draft saved</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {hasUnsavedChanges ? 'Save draft (unsaved)' : 'Save draft'}
                    </span>
                    <span className="sm:hidden">
                      {hasUnsavedChanges ? 'Save *' : 'Save'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNewAnalysis}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md border border-plum/25 bg-cream hover:bg-parchment text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                <RotateCcw className="w-3.5 h-3.5 text-umber" aria-hidden="true" />
                <span>New request</span>
              </button>
            </>
          ) : (
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded border border-umber/20 bg-parchment/60 text-umber text-[11px] font-medium">
              Draft – review before use
            </span>
          )}

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md border border-umber/25 bg-parchment/50 hover:bg-parchment text-charcoal text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
          >
            <span>Home</span>
          </button>
        </div>
      </div>

      {/* Storage Error / Quota Warning Banner */}
      {storageError && (
        <div
          role="alert"
          className="bg-muted-rose/45 border-t border-terracotta/40"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-start gap-2 text-xs text-charcoal">
            <AlertTriangle className="w-4 h-4 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
            <span>{storageError}</span>
          </div>
        </div>
      )}

      {/* Row 2: Workspace Overview Strip & Tabbed Navigation */}
      {analysis && (
        <div className="bg-parchment/85 border-t border-umber/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-2.5 pb-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cream border border-umber/20 text-charcoal">
                  <span className="text-umber">Findings</span>
                  <strong className="font-mono text-plum">{totalFindings}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cream border border-plum/20 text-plum">
                  <span>Confirmed</span>
                  <strong className="font-mono">{confirmedCount}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cream border border-terracotta/30 text-umber">
                  <span>Unclear</span>
                  <strong className="font-mono text-terracotta">{unclearCount}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cream border border-dashed border-umber/35 text-charcoal">
                  <span>Missing</span>
                  <strong className="font-mono">{missingCount}</strong>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cream border border-umber/20 text-charcoal">
                  <span className="text-umber">Categories settled</span>
                  <strong className="font-mono text-plum">
                    {resolvedCategoryCount}/{analysis.completeness.total_count}
                  </strong>
                </span>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium ${
                  allQuotesVerified
                    ? 'bg-cream border-plum/20 text-plum'
                    : 'bg-muted-rose/40 border-terracotta/40 text-umber'
                }`}
              >
                {allQuotesVerified ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                )}
                <span>
                  {analysis.evidence_stats.verified_quotes}/
                  {analysis.evidence_stats.total_quotes} quotes verified
                </span>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Workspace sections"
              className="grid grid-cols-2 sm:grid-cols-3 lg:inline-flex items-stretch gap-1 sm:gap-1.5"
            >
              <button
                type="button"
                role="tab"
                id="tab-findings"
                aria-selected={activeTab === 'findings'}
                aria-controls="panel-findings"
                title="Inspect verified quotes, unclear wording, and missing decisions"
                onClick={() => onSelectTab('findings')}
                onKeyDown={(e) => handleTabKeyDown(e, 'findings')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'findings'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <FileSearch className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="truncate">
                  Findings{' '}
                  <span className="font-mono text-[11px] sm:text-xs text-umber">
                    &middot; {totalFindings}
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-questions"
                aria-selected={activeTab === 'questions'}
                aria-controls="panel-questions"
                title="Review and confirm client answers to unresolved questions"
                onClick={() => onSelectTab('questions')}
                onKeyDown={(e) => handleTabKeyDown(e, 'questions')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'questions'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="truncate">
                  Questions{' '}
                  <span className="font-mono text-[11px] sm:text-xs text-umber">
                    &middot; {openQuestionCount}
                    <span className="hidden sm:inline"> open</span>
                    <span className="hidden xl:inline"> ({questionCount})</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-brief"
                aria-selected={activeTab === 'brief'}
                aria-controls="panel-brief"
                aria-label="Brief and Checklist"
                title="Edit brief fields, track deliverables, inspect versions, and export PDF"
                onClick={() => onSelectTab('brief')}
                onKeyDown={(e) => handleTabKeyDown(e, 'brief')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'brief'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="sm:hidden">Brief</span>
                <span className="hidden sm:inline">Brief &amp; Checklist</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-scope"
                aria-selected={activeTab === 'scope'}
                aria-controls="panel-scope"
                aria-label="Scope Changes"
                title="Compare a new client follow-up message against your established scope"
                onClick={() => onSelectTab('scope')}
                onKeyDown={(e) => handleTabKeyDown(e, 'scope')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'scope'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <GitBranch className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="truncate">
                  <span className="sm:hidden">Scope</span>
                  <span className="hidden sm:inline">Scope Changes</span>
                  {pendingScopeChangeCount > 0 && (
                    <span className="font-mono text-[11px] sm:text-xs text-terracotta ml-1">
                      &middot; {pendingScopeChangeCount}
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-impact"
                aria-selected={activeTab === 'impact'}
                aria-controls="panel-impact"
                aria-label="Scope Impact"
                title="Assess effort, budget, and timeline impact of accepted changes and track client approval"
                onClick={() => onSelectTab('impact')}
                onKeyDown={(e) => handleTabKeyDown(e, 'impact')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'impact'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="truncate">
                  <span className="sm:hidden">Impact</span>
                  <span className="hidden sm:inline">Scope Impact</span>
                  {acceptedScopeChangeCount > 0 && (
                    <span className="font-mono text-[11px] sm:text-xs text-plum ml-1">
                      &middot; {acceptedScopeChangeCount}
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-traceability"
                aria-selected={activeTab === 'traceability'}
                aria-controls="panel-traceability"
                aria-label="Requirement Traceability"
                title="Trace requirements from original client evidence to brief sections, deliverables, and scope changes"
                onClick={() => onSelectTab('traceability')}
                onKeyDown={(e) => handleTabKeyDown(e, 'traceability')}
                className={`flex items-center justify-center lg:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2.5 min-h-[44px] text-[11px] sm:text-sm border-b-2 rounded-t-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                  activeTab === 'traceability'
                    ? 'border-terracotta bg-cream text-plum font-semibold'
                    : 'border-transparent text-charcoal/75 font-medium hover:text-plum hover:bg-cream/50'
                }`}
              >
                <ListChecks className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="truncate">
                  <span className="sm:hidden">Traceability</span>
                  <span className="hidden sm:inline">Requirement Traceability</span>
                  {traceabilityGapCount > 0 && (
                    <span className="font-mono text-[11px] sm:text-xs text-umber ml-1">
                      &middot; {traceabilityGapCount}
                    </span>
                  )}
                </span>
              </button>
            </div>
          </div>

          {analysis.warnings.length > 0 && (
            <div className="bg-muted-rose/35 border-t border-terracotta/30">
              <div
                role="status"
                aria-live="polite"
                className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-start gap-2 text-xs text-charcoal"
              >
                <AlertTriangle
                  className="w-4 h-4 text-terracotta shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  {analysis.warnings.map((warning, idx) => (
                    <p key={idx}>{warning}</p>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
}