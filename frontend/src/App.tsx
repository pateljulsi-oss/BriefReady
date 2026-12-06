import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import AnalysisSubBar, { type ReviewTab } from './components/AnalysisSubBar';
import HeaderStepper from './components/HeaderStepper';
import CopyPage from './pages/CopyPage';
import PastePage, { SAMPLE_CLIENT_REQUEST } from './pages/PastePage';
import ReviewPage from './pages/ReviewPage';
import { analyzeRequestStream, ApiError } from './services/api';
import type {
  AnalyzeResponse,
  AppStep,
  BriefField,
  CategoryCompleteness,
  ClarificationQuestion,
  DeliverableItem,
  Finding,
  SavedDraft,
} from './types/analysis';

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
  const [step, setStep] = useState<AppStep>('paste');
  const [reviewTab, setReviewTab] = useState<ReviewTab>('findings');
  const [requestText, setRequestText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [unclearFindings, setUnclearFindings] = useState<Finding[]>([]);
  const [missingFindings, setMissingFindings] = useState<Finding[]>([]);
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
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
      return { categories: [] as CategoryCompleteness[], resolvedCount: 0 };
    }

    const categories: CategoryCompleteness[] = analysis.completeness.categories.map(
      (cat) => {
        const catConfirmed = analysis.confirmed.filter(
          (f) => f.category === cat.category
        );
        const catUnclear = unclearFindings.filter(
          (f) => f.category === cat.category
        );
        const catMissing = missingFindings.filter(
          (f) => f.category === cat.category
        );
        const catQuestions = questions.filter((q) => q.category === cat.category);

        const allUnclearResolved = catUnclear.every((f) => f.resolved_by_user);
        const allMissingResolved = catMissing.every((f) => f.resolved_by_user);
        const allQuestionsResolved = catQuestions.every((q) => q.resolved);
        const hasAnySettled =
          catConfirmed.length > 0 ||
          catUnclear.some((f) => f.resolved_by_user) ||
          catMissing.some((f) => f.resolved_by_user) ||
          catQuestions.some((q) => q.resolved);

        const resolved =
          hasAnySettled &&
          allUnclearResolved &&
          allMissingResolved &&
          allQuestionsResolved;

        return {
          ...cat,
          resolved,
          question_ids: catQuestions.map((q) => q.id),
        };
      }
    );

    return {
      categories,
      resolvedCount: categories.filter((c) => c.resolved).length,
    };
  }, [analysis, unclearFindings, missingFindings, questions]);

  const applyNewAnalysis = (result: AnalyzeResponse) => {
    setAnalysis(result);
    setUnclearFindings(result.unclear);
    setMissingFindings(result.missing);
    setQuestions(result.questions);
    setBriefFields(result.brief_fields);
    setDeliverables(result.deliverables);
    setHasUnsavedChanges(false);
    setReviewTab('findings');
    setStep('review');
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

  const syncUnresolvedSummaryInBrief = (
    fields: BriefField[],
    nextQuestions: ClarificationQuestion[],
    nextUnclear: Finding[],
    nextMissing: Finding[]
  ): BriefField[] => {
    if (!analysis) return fields;
    const unresolvedLabels = analysis.completeness.categories
      .filter((cat) => {
        const hasC = analysis.confirmed.some((f) => f.category === cat.category);
        const openU = nextUnclear.some(
          (f) => f.category === cat.category && !f.resolved_by_user
        );
        const openM = nextMissing.some(
          (f) => f.category === cat.category && !f.resolved_by_user
        );
        const openQ = nextQuestions.some(
          (q) => q.category === cat.category && !q.resolved
        );
        const settled =
          hasC ||
          nextUnclear.some((f) => f.category === cat.category && f.resolved_by_user) ||
          nextMissing.some((f) => f.category === cat.category && f.resolved_by_user);
        return !settled || openU || openM || openQ;
      })
      .map((cat) => cat.label);

    const openQCount = nextQuestions.filter((q) => !q.resolved).length;

    return fields.map((f) =>
      f.key === 'unresolved_decisions' && !f.edited_by_user
        ? {
            ...f,
            value:
              unresolvedLabels.length > 0
                ? unresolvedLabels.join(', ')
                : 'None — all 8 decision categories resolved',
            is_confirmed: unresolvedLabels.length === 0,
            client_hint:
              openQCount > 0 ? `${openQCount} open clarification question(s)` : null,
          }
        : f
    );
  };

  const handleResolveQuestion = (questionId: string, answerText: string) => {
    const trimmed = answerText.trim();
    if (!trimmed) return;

    const targetQuestion = questions.find((q) => q.id === questionId);
    if (!targetQuestion) return;

    const nextQuestions = questions.map((q) =>
      q.id === questionId ? { ...q, answer: trimmed, resolved: true } : q
    );
    const nextUnclear = unclearFindings.map((f) =>
      targetQuestion.finding_ids.includes(f.id)
        ? { ...f, user_answer: trimmed, resolved_by_user: true }
        : f
    );
    const nextMissing = missingFindings.map((f) =>
      targetQuestion.finding_ids.includes(f.id)
        ? { ...f, user_answer: trimmed, resolved_by_user: true }
        : f
    );

    const nextBrief = briefFields.map((field) => {
      if (field.edited_by_user) return field;
      if (field.key === 'unresolved_decisions') return field;
      if (!field.asked_in_question_ids.includes(questionId)) return field;

      if (
        field.key === 'developer_responsibilities' &&
        !trimmed.toLowerCase().includes('developer') &&
        !trimmed.toLowerCase().includes('agency')
      ) {
        return field;
      }

      const wasUnresolved =
        field.value === 'To be confirmed' || field.answered_by_question_id === questionId;

      return {
        ...field,
        value: wasUnresolved ? trimmed : `${field.value}; ${questionId}: ${trimmed}`,
        is_confirmed: true,
        answered_by_question_id: questionId,
      };
    });

    const syncedBrief = syncUnresolvedSummaryInBrief(
      nextBrief,
      nextQuestions,
      nextUnclear,
      nextMissing
    );

    const nextDeliverables = deliverables.map((d) =>
      !d.is_confirmed &&
      d.finding_id &&
      targetQuestion.finding_ids.includes(d.finding_id)
        ? {
            ...d,
            is_confirmed: true,
            text: `${d.text}: ${trimmed}`,
            completed: false,
          }
        : d
    );

    setQuestions(nextQuestions);
    setUnclearFindings(nextUnclear);
    setMissingFindings(nextMissing);
    setBriefFields(syncedBrief);
    setDeliverables(nextDeliverables);
    setHasUnsavedChanges(true);
  };

  const handleReopenQuestion = (questionId: string) => {
    const targetQuestion = questions.find((q) => q.id === questionId);
    if (!targetQuestion) return;

    const nextQuestions = questions.map((q) =>
      q.id === questionId ? { ...q, resolved: false } : q
    );
    const nextUnclear = unclearFindings.map((f) =>
      targetQuestion.finding_ids.includes(f.id)
        ? { ...f, resolved_by_user: false }
        : f
    );
    const nextMissing = missingFindings.map((f) =>
      targetQuestion.finding_ids.includes(f.id)
        ? { ...f, resolved_by_user: false }
        : f
    );

    const originalBriefMap = new Map(
      (analysis?.brief_fields ?? []).map((f) => [f.key, f])
    );

    const nextBrief = briefFields.map((field) => {
      if (field.edited_by_user) return field;
      if (field.answered_by_question_id === questionId) {
        const orig = originalBriefMap.get(field.key);
        return orig ? { ...orig, answered_by_question_id: null } : field;
      }
      return field;
    });

    const syncedBrief = syncUnresolvedSummaryInBrief(
      nextBrief,
      nextQuestions,
      nextUnclear,
      nextMissing
    );

    const originalDelivMap = new Map(
      (analysis?.deliverables ?? []).map((d) => [d.id, d])
    );
    const nextDeliverables = deliverables.map((d) => {
      if (
        d.finding_id &&
        targetQuestion.finding_ids.includes(d.finding_id) &&
        originalDelivMap.get(d.id)?.is_confirmed === false
      ) {
        const orig = originalDelivMap.get(d.id)!;
        return { ...orig };
      }
      return d;
    });

    setQuestions(nextQuestions);
    setUnclearFindings(nextUnclear);
    setMissingFindings(nextMissing);
    setBriefFields(syncedBrief);
    setDeliverables(nextDeliverables);
    setHasUnsavedChanges(true);
  };

  const handleUpdateQuestions = (next: ClarificationQuestion[]) => {
    setQuestions(next);
    setBriefFields((prev) =>
      syncUnresolvedSummaryInBrief(prev, next, unclearFindings, missingFindings)
    );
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
      step,
      reviewTab,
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
    setBriefFields(draft.briefFields);
    setDeliverables(draft.deliverables);
    setReviewTab(draft.reviewTab);
    setStep(draft.step === 'paste' ? 'review' : draft.step);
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
    setBriefFields([]);
    setDeliverables([]);
    setRequestText('');
    setHasUnsavedChanges(false);
    setErrorMessage(null);
    setReviewTab('findings');
    setStep('paste');
  };

  const handleNewRequestClick = () => {
    if (hasUnsavedChanges) {
      setShowDiscardModal(true);
    } else {
      performFreshReset();
    }
  };

  const handleSelectStep = (nextStep: AppStep) => {
    if (nextStep !== 'paste' && !analysis) return;
    setStep(nextStep);
    if (nextStep === 'review' && reviewTab === 'brief') {
      setReviewTab('findings');
    } else if (nextStep === 'copy') {
      setReviewTab('brief');
    }
  };

  const handleSelectSubTab = (tab: ReviewTab) => {
    setReviewTab(tab);
    if (tab === 'brief') {
      setStep('copy');
    } else {
      setStep('review');
    }
  };

  const openQuestions = questions.filter((q) => !q.resolved);
  const highPriorityOpenCount = openQuestions.filter((q) => q.priority === 'high').length;

  return (
    <div className="min-h-screen bg-parchment text-charcoal flex flex-col">
      <div className="sticky top-0 z-30">
        <HeaderStepper
          currentStep={step}
          hasResult={analysis !== null}
          isDemo={analysis?.is_demo ?? false}
          modeLabel={analysis?.mode_label}
          onSelectStep={handleSelectStep}
          onNewRequest={handleNewRequestClick}
        />

        {step !== 'paste' && analysis && (
          <AnalysisSubBar
            analysis={analysis}
            activeTab={reviewTab}
            questionCount={questions.length}
            openQuestionCount={openQuestions.length}
            highPriorityCount={highPriorityOpenCount}
            resolvedCategoryCount={liveCompleteness.resolvedCount}
            hasUnsavedChanges={hasUnsavedChanges}
            savedDraftAt={savedDraftAt}
            onSaveDraft={handleSaveDraftInBrowser}
            onSelectTab={handleSelectSubTab}
          />
        )}
      </div>

      {step === 'paste' && (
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

      {step === 'review' && analysis && (
        <ReviewPage
          analysis={analysis}
          unclearFindings={unclearFindings}
          missingFindings={missingFindings}
          activeMode={reviewTab === 'questions' ? 'questions' : 'findings'}
          questions={questions}
          liveCategories={liveCompleteness.categories}
          liveResolvedCount={liveCompleteness.resolvedCount}
          onUpdateQuestions={handleUpdateQuestions}
          onResolveQuestion={handleResolveQuestion}
          onReopenQuestion={handleReopenQuestion}
          onGoToQuestions={() => handleSelectSubTab('questions')}
          onGoToCopy={() => handleSelectSubTab('brief')}
        />
      )}

      {step === 'copy' && analysis && (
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
                <AlertTriangle className="w-5 h-5 text-terracotta shrink-0" />
                <h2 className="text-base font-semibold">Discard unsaved edits?</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="text-umber hover:text-charcoal"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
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