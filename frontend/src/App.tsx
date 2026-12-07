import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import PublicNavbar from './components/PublicNavbar';
import WorkspaceHeader, { type WorkspaceTab } from './components/WorkspaceHeader';
import CopyPage from './pages/CopyPage';
import LandingPage from './pages/LandingPage';
import PastePage, { SAMPLE_CLIENT_REQUEST } from './pages/PastePage';
import ReviewPage from './pages/ReviewPage';
import { analyzeRequestStream, ApiError } from './services/api';
import type {
  AnalyzeResponse,
  BriefField,
  ClarificationQuestion,
  DeliverableItem,
  Finding,
  SavedDraft,
} from './types/analysis';
import {
  applyQuestionAnswer,
  computeLiveCompleteness,
  getQuestionStatus,
  reopenQuestionState,
  syncUnresolvedSummaryInBrief,
} from './utils/clarification';

const DRAFT_STORAGE_KEY = 'briefready_saved_draft_v1';

function readStoredDraft(): SavedDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedDraft;
  } catch {
    return null;
  }
}

export default function App() {
  const [view, setView] = useState<'home' | 'workspace'>('home');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('findings');
  const [requestText, setRequestText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [unclearFindings, setUnclearFindings] = useState<Finding[]>([]);
  const [missingFindings, setMissingFindings] = useState<Finding[]>([]);
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [briefFields, setBriefFields] = useState<BriefField[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>([]);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [savedDraftAt, setSavedDraftAt] = useState<string | null>(
    () => readStoredDraft()?.savedAt ?? null
  );
  const [showDiscardModal, setShowDiscardModal] = useState<boolean>(false);

  const inFlightRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isLoading) return;
    const startMs = performance.now();
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startMs) / 1000);
    }, 100);
    return () => window.clearInterval(interval);
  }, [isLoading]);

  const liveCompleteness = useMemo(() => {
    if (!analysis) {
      return { categories: [], resolvedCount: 0 };
    }
    return computeLiveCompleteness(
      analysis,
      unclearFindings,
      missingFindings,
      questions
    );
  }, [analysis, unclearFindings, missingFindings, questions]);

  const applyNewAnalysis = (result: AnalyzeResponse) => {
    setAnalysis(result);
    setUnclearFindings(result.unclear);
    setMissingFindings(result.missing);
    setQuestions(result.questions);
    setAnswerDrafts({});
    setBriefFields(result.brief_fields);
    setDeliverables(result.deliverables);
    setHasUnsavedChanges(false);
    setActiveTab('findings');
    setView('workspace');
  };

  const handleAnalyze = async (useDemo = false, overrideText?: string) => {
    if (inFlightRef.current) return;

    const targetText = overrideText ?? requestText;
    if (!targetText.trim()) {
      setErrorMessage('Please paste a client project request before analyzing.');
      return;
    }

    inFlightRef.current = true;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setProgressMessage('Starting analysis...');
    setErrorMessage(null);

    const clickStart = performance.now();

    try {
      const result = await analyzeRequestStream(
        targetText,
        useDemo,
        (_stage, message) => setProgressMessage(message),
        controller.signal
      );

      const responseReceived = performance.now();
      const roundTripMs = Math.round(responseReceived - clickStart);

      applyNewAnalysis(result);

      requestAnimationFrame(() => {
        const renderMs = Math.round(performance.now() - responseReceived);
        const t = result.timings;
        console.info(
          '[BriefReady Timing]',
          `round_trip=${roundTripMs}ms`,
          `react_render=${renderMs}ms`,
          t
            ? `| backend_total=${t.total_backend_ms}ms (prep=${t.prep_ms}ms, model_api=${t.model_api_ms}ms, parse=${t.parse_validate_ms}ms, rules_brief=${t.rules_and_brief_ms}ms, model=${t.model_used}, attempts=${t.attempts})`
            : ''
        );
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('An unexpected error occurred while analyzing the request.');
      }
    } finally {
      inFlightRef.current = false;
      abortControllerRef.current = null;
      setIsLoading(false);
      setProgressMessage(null);
    }
  };

  const handleCancelAnalyze = () => {
    abortControllerRef.current?.abort();
  };

  const handleTryDemo = () => {
    if (inFlightRef.current) return;
    const textToUse = requestText.trim() ? requestText : SAMPLE_CLIENT_REQUEST;
    setRequestText(textToUse);
    setErrorMessage(null);
    handleAnalyze(true, textToUse);
  };

  const handleChangeAnswerDraft = (questionId: string, value: string) => {
    setAnswerDrafts((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleSubmitQuestionAnswer = (
    questionId: string,
    answerText: string,
    intent: 'note' | 'confirm'
  ) => {
    if (!analysis) return;
    const synced = applyQuestionAnswer(
      {
        analysis,
        unclearFindings,
        missingFindings,
        questions,
        briefFields,
        deliverables,
      },
      questionId,
      answerText,
      intent
    );

    setUnclearFindings(synced.unclearFindings);
    setMissingFindings(synced.missingFindings);
    setQuestions(synced.questions);
    setBriefFields(synced.briefFields);
    setDeliverables(synced.deliverables);
    setHasUnsavedChanges(true);
  };

  const handleReopenQuestion = (questionId: string) => {
    if (!analysis) return;
    const target = questions.find((q) => q.id === questionId);
    if (target) {
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: target.answer }));
    }
    const synced = reopenQuestionState(
      {
        analysis,
        unclearFindings,
        missingFindings,
        questions,
        briefFields,
        deliverables,
      },
      questionId
    );
    setUnclearFindings(synced.unclearFindings);
    setMissingFindings(synced.missingFindings);
    setQuestions(synced.questions);
    setBriefFields(synced.briefFields);
    setDeliverables(synced.deliverables);
    setHasUnsavedChanges(true);
  };

  const handleUpdateQuestions = (next: ClarificationQuestion[]) => {
    setQuestions(next);
    if (analysis) {
      setBriefFields((prev) =>
        syncUnresolvedSummaryInBrief(
          analysis,
          prev,
          next,
          unclearFindings,
          missingFindings
        )
      );
    }
    setHasUnsavedChanges(true);
  };

  const handleUpdateBriefFields = (next: BriefField[]) => {
    setBriefFields(next);
    setHasUnsavedChanges(true);
  };

  const handleUpdateDeliverables = (next: DeliverableItem[]) => {
    setDeliverables(next);
    const confirmedTexts = next.filter((d) => d.is_confirmed).map((d) => d.text);
    setBriefFields((prev) =>
      prev.map((f) =>
        f.key === 'deliverables' && !f.edited_by_user
          ? {
              ...f,
              value:
                confirmedTexts.length > 0
                  ? confirmedTexts.join('; ')
                  : 'To be confirmed',
              is_confirmed: confirmedTexts.length > 0,
            }
          : f
      )
    );
    setHasUnsavedChanges(true);
  };

  const handleSaveDraftInBrowser = () => {
    if (!analysis) return;
    const nowIso = new Date().toISOString();
    const draft: SavedDraft = {
      savedAt: nowIso,
      step: activeTab === 'brief' ? 'copy' : 'review',
      reviewTab: activeTab,
      requestText,
      analysis: {
        ...analysis,
        unclear: unclearFindings,
        missing: missingFindings,
      },
      questions,
      briefFields,
      deliverables,
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      setSavedDraftAt(nowIso);
      setHasUnsavedChanges(false);
    } catch {
      setErrorMessage('Could not save draft to browser storage.');
    }
  };

  const handleResumeSavedDraft = () => {
    const draft = readStoredDraft();
    if (!draft) return;
    setRequestText(draft.requestText);
    setAnalysis(draft.analysis);
    setUnclearFindings(draft.analysis.unclear);
    setMissingFindings(draft.analysis.missing);
    setQuestions(draft.questions);
    setAnswerDrafts({});
    setBriefFields(draft.briefFields);
    setDeliverables(draft.deliverables);
    setActiveTab(draft.reviewTab);
    setView('workspace');
    setHasUnsavedChanges(false);
    setErrorMessage(null);
  };

  const handleDiscardSavedDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedDraftAt(null);
  };

  const performFreshReset = () => {
    setShowDiscardModal(false);
    setAnalysis(null);
    setUnclearFindings([]);
    setMissingFindings([]);
    setQuestions([]);
    setAnswerDrafts({});
    setBriefFields([]);
    setDeliverables([]);
    setRequestText('');
    setHasUnsavedChanges(false);
    setErrorMessage(null);
    setActiveTab('findings');
    setView('workspace');
  };

  const handleNewRequestClick = () => {
    if (hasUnsavedChanges) {
      setShowDiscardModal(true);
    } else {
      performFreshReset();
    }
  };

  const handleOpenWorkspace = () => {
    setView('workspace');
    window.scrollTo({ top: 0 });
  };

  const handleGoHome = () => {
    setView('home');
    window.scrollTo({ top: 0 });
  };

  const openQuestions = questions.filter(
    (q) => getQuestionStatus(q) !== 'decision_confirmed'
  );

  if (view === 'home') {
    return (
      <div className="min-h-screen bg-parchment text-charcoal flex flex-col">
        <PublicNavbar
          onOpenWorkspace={handleOpenWorkspace}
          hasActiveAnalysis={analysis !== null}
        />
        <LandingPage
          hasActiveAnalysis={analysis !== null}
          savedDraftAt={savedDraftAt}
          onOpenWorkspace={handleOpenWorkspace}
          onResumeDraft={handleResumeSavedDraft}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-parchment text-charcoal flex flex-col">
      <WorkspaceHeader
        analysis={analysis}
        activeTab={activeTab}
        confirmedCount={analysis?.confirmed.length ?? 0}
        unclearCount={unclearFindings.length}
        missingCount={missingFindings.length}
        questionCount={questions.length}
        openQuestionCount={openQuestions.length}
        resolvedCategoryCount={liveCompleteness.resolvedCount}
        hasUnsavedChanges={hasUnsavedChanges}
        savedDraftAt={savedDraftAt}
        onGoHome={handleGoHome}
        onNewAnalysis={handleNewRequestClick}
        onSaveDraft={handleSaveDraftInBrowser}
        onSelectTab={setActiveTab}
      />

      {!analysis && (
        <PastePage
          requestText={requestText}
          isLoading={isLoading}
          progressMessage={progressMessage}
          elapsedSeconds={elapsedSeconds}
          errorMessage={errorMessage}
          savedDraftAt={savedDraftAt}
          onChangeText={(val) => {
            setRequestText(val);
            if (errorMessage) setErrorMessage(null);
          }}
          onAnalyze={(demo) => handleAnalyze(demo)}
          onCancelAnalyze={handleCancelAnalyze}
          onTryDemo={handleTryDemo}
          onLoadSample={() => {
            setRequestText(SAMPLE_CLIENT_REQUEST);
            setErrorMessage(null);
          }}
          onClear={() => {
            setRequestText('');
            setErrorMessage(null);
          }}
          onResumeDraft={handleResumeSavedDraft}
          onDiscardDraft={handleDiscardSavedDraft}
        />
      )}

      {analysis && activeTab !== 'brief' && (
        <ReviewPage
          analysis={analysis}
          unclearFindings={unclearFindings}
          missingFindings={missingFindings}
          activeMode={activeTab === 'questions' ? 'questions' : 'findings'}
          questions={questions}
          answerDrafts={answerDrafts}
          liveCategories={liveCompleteness.categories}
          liveResolvedCount={liveCompleteness.resolvedCount}
          onChangeAnswerDraft={handleChangeAnswerDraft}
          onUpdateQuestions={handleUpdateQuestions}
          onSubmitQuestionAnswer={handleSubmitQuestionAnswer}
          onReopenQuestion={handleReopenQuestion}
          onGoToQuestions={() => setActiveTab('questions')}
          onGoToCopy={() => setActiveTab('brief')}
        />
      )}

      {analysis && activeTab === 'brief' && (
        <CopyPage
          analysis={analysis}
          briefFields={briefFields}
          deliverables={deliverables}
          questions={questions}
          liveResolvedCount={liveCompleteness.resolvedCount}
          onUpdateBriefFields={handleUpdateBriefFields}
          onUpdateDeliverables={handleUpdateDeliverables}
        />
      )}

      {showDiscardModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-charcoal/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full bg-cream border border-umber/30 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-plum">
                <AlertTriangle className="w-5 h-5 text-terracotta shrink-0" aria-hidden="true" />
                <h2 className="text-base font-semibold">Discard unsaved edits?</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="p-1 text-umber hover:text-charcoal rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-charcoal/80 leading-relaxed">
              You have unsaved answers or edits on this project. Starting a new request
              will clear the current temporary workspace so nothing leaks into the next
              project.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  handleSaveDraftInBrowser();
                  performFreshReset();
                }}
                className="px-3.5 py-2 rounded-md border border-plum/30 bg-parchment hover:bg-parchment/70 text-plum text-xs font-medium"
              >
                Save draft &amp; start fresh
              </button>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="px-3.5 py-2 rounded-md border border-umber/25 text-charcoal text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performFreshReset}
                className="px-4 py-2 rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-medium"
              >
                Discard &amp; start fresh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}