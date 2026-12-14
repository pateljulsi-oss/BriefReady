import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import PublicNavbar from './components/PublicNavbar';
import ScopeChangesPanel from './components/ScopeChangesPanel';
import ScopeImpactPanel from './components/ScopeImpactPanel';
import TraceabilityPanel from './components/TraceabilityPanel';
import WorkspaceHeader, {
  type AutosaveStatus,
  type WorkspaceTab,
} from './components/WorkspaceHeader';
import CopyPage from './pages/CopyPage';
import LandingPage from './pages/LandingPage';
import PastePage, { SAMPLE_CLIENT_REQUEST } from './pages/PastePage';
import ReviewPage from './pages/ReviewPage';
import {
  analyzeRequestStream,
  ApiError,
  compareScopeChanges,
  downloadChangeRequestPdf,
  evaluateClarificationOnServer,
} from './services/api';
import type {
  ActiveWorkspaceSnapshot,
  AnalyzeResponse,
  ApprovalHistoryEntry,
  ApprovalState,
  ApprovalStatus,
  BriefField,
  BriefVersionSnapshot,
  ChangeRequestRevision,
  ClarificationQuestion,
  DeliverableItem,
  DetectedScopeChange,
  Finding,
  RequirementTraceabilityOverride,
  SavedDraft,
  ScopeChangeSessionState,
  ScopeImpactAssessment,
  TraceabilityWorkspaceState,
} from './types/analysis';
import {
  applyQuestionAnswer,
  buildClarificationContext,
  computeLiveCompleteness,
  fromServerEvaluation,
  getQuestionStatus,
  reopenQuestionState,
  syncUnresolvedSummaryInBrief,
  type AnswerEvaluation,
} from './utils/clarification';
import {
  appendAcceptedScopeChangeRecord,
  applyAcceptedScopeChange,
  buildScopeBaseline,
  createEmptyScopeSession,
  validateScopeMessage,
} from './utils/scopeChanges';
import {
  appendApprovalHistory,
  appendChangeRequestRevision,
  APPROVAL_STATUS_LABELS,
  buildChangeRequestDocument,
  buildChangeRequestExportPayload,
  calculateImpactTotals,
  createEmptyImpactAssessment,
  createInitialApprovalState,
  extractConfirmedBriefHints,
  getAcceptedScopeChangeRecords,
  hasChangeRequestDivergedFromRevision,
  transitionApprovalStatus,
} from './utils/scopeImpact';
import {
  buildTraceabilityAnalysis,
  createEmptyTraceabilityState,
  updateRequirementOverride,
} from './utils/traceability';
import {
  clearActiveWorkspace,
  createProjectId,
  discardNamedDraft,
  loadActiveWorkspace,
  loadNamedDraft,
  recordMeaningfulVersion,
  saveActiveWorkspace,
  saveNamedDraft,
} from './utils/versionHistory';

export default function App() {
  const initialActiveRef = useRef(loadActiveWorkspace());
  const initialDraftRef = useRef(loadNamedDraft());
  const initialActive = initialActiveRef.current.data;
  const initialRecoveredText =
    initialActiveRef.current.recoveredRequestText ??
    initialDraftRef.current.recoveredRequestText ??
    '';

  const [projectId, setProjectId] = useState<string>(
    () => initialActive?.projectId ?? createProjectId()
  );
  const [view, setView] = useState<'home' | 'workspace'>(
    () =>
      initialActive?.view ??
      (initialRecoveredText ? 'workspace' : 'home')
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    () => initialActive?.activeTab ?? 'findings'
  );
  const [requestText, setRequestText] = useState<string>(
    () => initialActive?.requestText ?? initialRecoveredText
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [lastWasDemo, setLastWasDemo] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(
    () => initialActive?.analysis ?? null
  );
  const [unclearFindings, setUnclearFindings] = useState<Finding[]>(
    () => initialActive?.unclearFindings ?? []
  );
  const [missingFindings, setMissingFindings] = useState<Finding[]>(
    () => initialActive?.missingFindings ?? []
  );
  const [questions, setQuestions] = useState<ClarificationQuestion[]>(
    () => initialActive?.questions ?? []
  );
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>(
    () => initialActive?.answerDrafts ?? {}
  );
  const [evaluatingQuestionId, setEvaluatingQuestionId] = useState<string | null>(null);
  const [clarifyNotice, setClarifyNotice] = useState<string | null>(null);
  const [briefFields, setBriefFields] = useState<BriefField[]>(
    () => initialActive?.briefFields ?? []
  );
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>(
    () => initialActive?.deliverables ?? []
  );
  const [versions, setVersions] = useState<BriefVersionSnapshot[]>(
    () => initialActive?.versions ?? []
  );

  const [scopeSession, setScopeSession] = useState<ScopeChangeSessionState>(
    () => initialActive?.scopeSession ?? createEmptyScopeSession()
  );
  const [isComparingScope, setIsComparingScope] = useState<boolean>(false);
  const [scopeErrorMessage, setScopeErrorMessage] = useState<string | null>(null);
  const [scopeActionNotice, setScopeActionNotice] = useState<string | null>(null);

  const [impactAssessment, setImpactAssessment] = useState<ScopeImpactAssessment>(
    () => initialActive?.impactAssessment ?? createEmptyImpactAssessment()
  );
  const [approvalState, setApprovalState] = useState<ApprovalState>(
    () => initialActive?.approvalState ?? createInitialApprovalState()
  );
  const [changeRequestVersions, setChangeRequestVersions] = useState<
    ChangeRequestRevision[]
  >(() => initialActive?.changeRequestVersions ?? []);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalHistoryEntry[]>(
    () => initialActive?.approvalHistory ?? []
  );
  const [isExportingChangeRequestPdf, setIsExportingChangeRequestPdf] =
    useState<boolean>(false);
  const [impactExportError, setImpactExportError] = useState<string | null>(null);
  const [impactActionNotice, setImpactActionNotice] = useState<string | null>(null);
  const [impactApprovalError, setImpactApprovalError] = useState<string | null>(null);

  const [traceabilityState, setTraceabilityState] =
    useState<TraceabilityWorkspaceState>(
      () => initialActive?.traceabilityState ?? createEmptyTraceabilityState()
    );

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(
    () => initialActive?.hasUnsavedChanges ?? false
  );
  const [savedDraftAt, setSavedDraftAt] = useState<string | null>(
    () => initialDraftRef.current.data?.savedAt ?? null
  );
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>(() =>
    initialActive ? 'saved' : 'idle'
  );
  const [storageError, setStorageError] = useState<string | null>(
    () =>
      initialActiveRef.current.error ||
      initialDraftRef.current.error ||
      null
  );
  const [showDiscardModal, setShowDiscardModal] = useState<boolean>(false);

  const inFlightRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isFirstRenderRef = useRef<boolean>(true);

  useEffect(() => {
    if (!isLoading) return;
    const startMs = performance.now();
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startMs) / 1000);
    }, 100);
    return () => window.clearInterval(interval);
  }, [isLoading]);

  // Debounced autosave (750ms) for active workspace & refresh recovery
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    if (!analysis && !requestText.trim()) {
      clearActiveWorkspace();
      setAutosaveStatus('idle');
      return;
    }

    setAutosaveStatus('saving');
    const timer = window.setTimeout(() => {
      const snapshot: ActiveWorkspaceSnapshot = {
        schemaVersion: 1,
        projectId,
        savedAt: new Date().toISOString(),
        view,
        activeTab,
        requestText,
        analysis: analysis
          ? {
              ...analysis,
              unclear: unclearFindings,
              missing: missingFindings,
            }
          : null,
        unclearFindings,
        missingFindings,
        questions,
        answerDrafts,
        briefFields,
        deliverables,
        versions,
        hasUnsavedChanges,
        scopeSession,
        impactAssessment,
        approvalState,
        changeRequestVersions,
        approvalHistory,
        traceabilityState,
      };
      const res = saveActiveWorkspace(snapshot);
      if (res.ok) {
        setAutosaveStatus('saved');
        setStorageError(res.error ?? null);
      } else {
        setAutosaveStatus('error');
        setStorageError(res.error ?? 'Autosave failed.');
      }
    }, 750);

    return () => window.clearTimeout(timer);
  }, [
    projectId,
    view,
    activeTab,
    requestText,
    analysis,
    unclearFindings,
    missingFindings,
    questions,
    answerDrafts,
    briefFields,
    deliverables,
    versions,
    hasUnsavedChanges,
    scopeSession,
    impactAssessment,
    approvalState,
    changeRequestVersions,
    approvalHistory,
    traceabilityState,
  ]);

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

  const scopeBaseline = useMemo(() => {
    if (!analysis) return [];
    return buildScopeBaseline({
      analysis,
      questions,
      briefFields,
      deliverables,
      supersededBaselineIds: scopeSession.supersededBaselineIds,
    });
  }, [
    analysis,
    questions,
    briefFields,
    deliverables,
    scopeSession.supersededBaselineIds,
  ]);

  const acceptedScopeRecords = useMemo(
    () => getAcceptedScopeChangeRecords(scopeSession),
    [scopeSession]
  );

  const acceptedScopeChanges = useMemo(
    () => acceptedScopeRecords.map((r) => r.change),
    [acceptedScopeRecords]
  );

  const latestChangeRequestRevision =
    changeRequestVersions.length > 0
      ? changeRequestVersions[changeRequestVersions.length - 1]
      : null;

  const hasUnsavedRevisionChanges = useMemo(
    () =>
      hasChangeRequestDivergedFromRevision({
        latestRevision: latestChangeRequestRevision,
        acceptedRecords: acceptedScopeRecords,
        assessment: impactAssessment,
      }),
    [latestChangeRequestRevision, acceptedScopeRecords, impactAssessment]
  );

  const latestApprovedEvent = useMemo(
    () => [...approvalHistory].reverse().find((e) => e.toStatus === 'approved') ?? null,
    [approvalHistory]
  );

  const briefHints = useMemo(
    () => extractConfirmedBriefHints(briefFields),
    [briefFields]
  );

  const changeRequestDoc = useMemo(() => {
    if (!analysis) return null;
    const stableCreatedAt =
      impactAssessment.updatedAt ??
      scopeSession.lastComparedAt ??
      initialActive?.savedAt ??
      new Date().toISOString();

    return buildChangeRequestDocument({
      analysis,
      questions,
      deliverables,
      scopeSession,
      assessment: impactAssessment,
      approvalState,
      hasUnsavedRevisionChanges,
      createdAt: stableCreatedAt,
    });
  }, [
    analysis,
    questions,
    deliverables,
    scopeSession,
    impactAssessment,
    approvalState,
    hasUnsavedRevisionChanges,
    initialActive?.savedAt,
  ]);

  const traceabilityResult = useMemo(() => {
    if (!analysis) return null;
    return buildTraceabilityAnalysis({
      analysis,
      unclearFindings,
      missingFindings,
      questions,
      briefFields,
      deliverables,
      scopeSession,
      versions,
      changeRequestVersions,
      traceabilityState,
    });
  }, [
    analysis,
    unclearFindings,
    missingFindings,
    questions,
    briefFields,
    deliverables,
    scopeSession,
    versions,
    changeRequestVersions,
    traceabilityState,
  ]);

  const commitVersionSnapshot = (
    targetProjectId: string,
    baseVersions: BriefVersionSnapshot[],
    summary: string,
    snapAnalysis: AnalyzeResponse,
    snapUnclear: Finding[],
    snapMissing: Finding[],
    snapQuestions: ClarificationQuestion[],
    snapBriefFields: BriefField[],
    snapDeliverables: DeliverableItem[],
    reqText: string,
    snapScopeSession: ScopeChangeSessionState | null = scopeSession,
    snapImpactAssessment: ScopeImpactAssessment | null = impactAssessment,
    snapTraceabilityState: TraceabilityWorkspaceState | null = traceabilityState
  ): BriefVersionSnapshot[] => {
    const comp = computeLiveCompleteness(
      snapAnalysis,
      snapUnclear,
      snapMissing,
      snapQuestions
    );
    const { versions: nextVersions, created } = recordMeaningfulVersion(baseVersions, {
      projectId: targetProjectId,
      summary,
      resolvedCount: comp.resolvedCount,
      totalCount: snapAnalysis.completeness.total_count,
      requestText: reqText,
      analysis: snapAnalysis,
      unclearFindings: snapUnclear,
      missingFindings: snapMissing,
      questions: snapQuestions,
      briefFields: snapBriefFields,
      deliverables: snapDeliverables,
      scopeSession: snapScopeSession,
      impactAssessment: snapImpactAssessment,
      traceabilityState: snapTraceabilityState,
    });
    if (created) {
      setVersions(nextVersions);
      return nextVersions;
    }
    return baseVersions;
  };

  const applyNewAnalysis = (result: AnalyzeResponse) => {
    const newProjectId = createProjectId();
    const freshScope = createEmptyScopeSession();
    const freshImpact = createEmptyImpactAssessment();
    const freshTraceability = createEmptyTraceabilityState();
    setProjectId(newProjectId);
    setAnalysis(result);
    setUnclearFindings(result.unclear);
    setMissingFindings(result.missing);
    setQuestions(result.questions);
    setAnswerDrafts({});
    setClarifyNotice(null);
    setBriefFields(result.brief_fields);
    setDeliverables(result.deliverables);
    setScopeSession(freshScope);
    setScopeErrorMessage(null);
    setScopeActionNotice(null);
    setImpactAssessment(freshImpact);
    setApprovalState(createInitialApprovalState());
    setChangeRequestVersions([]);
    setApprovalHistory([]);
    setImpactExportError(null);
    setImpactActionNotice(null);
    setImpactApprovalError(null);
    setTraceabilityState(freshTraceability);
    setHasUnsavedChanges(false);
    setActiveTab('findings');
    setView('workspace');

    commitVersionSnapshot(
      newProjectId,
      [],
      'Initial verified extraction',
      result,
      result.unclear,
      result.missing,
      result.questions,
      result.brief_fields,
      result.deliverables,
      result.original_request,
      freshScope,
      freshImpact,
      freshTraceability
    );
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

    setLastWasDemo(useDemo);
    setIsLoading(true);
    setProgressStage('connecting');
    setProgressMessage('Sending request to BriefReady backend...');
    setErrorMessage(null);

    const clickStart = performance.now();

    try {
      const result = await analyzeRequestStream(
        targetText,
        useDemo,
        (stage, message) => {
          setProgressStage(stage);
          setProgressMessage(message);
        },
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
      setProgressStage(null);
      setProgressMessage(null);
    }
  };

  const handleCancelAnalyze = () => {
    abortControllerRef.current?.abort();
  };

  const handleTryDemo = () => {
    if (inFlightRef.current) return;
    const trimmedLen = requestText.trim().length;
    const useSampleFallback = trimmedLen < 5 || requestText.length > 6000;
    const textToUse = useSampleFallback ? SAMPLE_CLIENT_REQUEST : requestText;
    setRequestText(textToUse);
    setErrorMessage(null);
    handleAnalyze(true, textToUse);
  };

  const handleChangeAnswerDraft = (questionId: string, value: string) => {
    setAnswerDrafts((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleSubmitQuestionAnswer = async (
    questionId: string,
    answerText: string,
    intent: 'note' | 'confirm'
  ) => {
    if (!analysis || evaluatingQuestionId) return;
    const targetQuestion = questions.find((q) => q.id === questionId);
    if (!targetQuestion) return;

    setEvaluatingQuestionId(questionId);
    setClarifyNotice(null);

    let authoritativeEval: AnswerEvaluation | undefined;
    const ctx = buildClarificationContext(analysis, questions, targetQuestion);

    try {
      const serverRes = await evaluateClarificationOnServer({
        question_id: targetQuestion.id,
        question: targetQuestion.question,
        category: targetQuestion.category,
        answer: answerText,
        confirmed_items: ctx.confirmedItems ?? [],
        confirmed_answers: ctx.confirmedAnswers ?? {},
        parent_question: ctx.parentQuestion ?? null,
        parent_answer: ctx.parentAnswer ?? null,
        target_missing_parts: ctx.targetMissingParts ?? [],
      });
      authoritativeEval = fromServerEvaluation(serverRes);
    } catch {
      setClarifyNotice(
        'Backend evaluator was unreachable; evaluated using synchronized local rules.'
      );
    } finally {
      setEvaluatingQuestionId(null);
    }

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
      intent,
      authoritativeEval
    );

    setUnclearFindings(synced.unclearFindings);
    setMissingFindings(synced.missingFindings);
    setQuestions(synced.questions);
    setBriefFields(synced.briefFields);
    setDeliverables(synced.deliverables);
    setHasUnsavedChanges(true);

    const updatedQ = synced.questions.find((q) => q.id === questionId);
    if (updatedQ && getQuestionStatus(updatedQ) === 'decision_confirmed') {
      commitVersionSnapshot(
        projectId,
        versions,
        `Confirmed ${questionId}`,
        analysis,
        synced.unclearFindings,
        synced.missingFindings,
        synced.questions,
        synced.briefFields,
        synced.deliverables,
        analysis.original_request,
        scopeSession,
        impactAssessment,
        traceabilityState
      );
    }
  };

  const handleReopenQuestion = (questionId: string) => {
    if (!analysis) return;
    const target = questions.find((q) => q.id === questionId);
    if (target) {
      const baseAns = target.answer.split(' | Follow-up ')[0].trim();
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: baseAns }));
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

    commitVersionSnapshot(
      projectId,
      versions,
      `Reopened ${questionId}`,
      analysis,
      synced.unclearFindings,
      synced.missingFindings,
      synced.questions,
      synced.briefFields,
      synced.deliverables,
      analysis.original_request,
      scopeSession,
      impactAssessment,
      traceabilityState
    );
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

  const handleCompareScope = async () => {
    if (!analysis || isComparingScope) return;
    const validationErr = validateScopeMessage(scopeSession.newMessage);
    if (validationErr) {
      setScopeErrorMessage(validationErr);
      return;
    }
    if (scopeBaseline.length === 0) {
      setScopeErrorMessage(
        'No confirmed baseline scope is available to compare against. Confirm at least one requirement or decision first.'
      );
      return;
    }

    setIsComparingScope(true);
    setScopeErrorMessage(null);
    setScopeActionNotice(null);

    try {
      const response = await compareScopeChanges({
        baseline_items: scopeBaseline,
        new_message: scopeSession.newMessage,
      });

      const initialDecisions: Record<string, 'pending'> = {};
      for (const c of response.changes) {
        initialDecisions[c.id] = 'pending';
      }

      setScopeSession((prev) => ({
        ...prev,
        result: response,
        reviewDecisions: initialDecisions,
        acceptedChanges: prev.acceptedChanges ?? [],
        supersededBaselineIds: prev.supersededBaselineIds,
        lastComparedAt: new Date().toISOString(),
      }));
      setHasUnsavedChanges(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setScopeErrorMessage(err.message);
      } else {
        setScopeErrorMessage('Could not compare scope changes. Please try again.');
      }
    } finally {
      setIsComparingScope(false);
    }
  };

  const handleAcceptScopeChange = (change: DetectedScopeChange) => {
    if (!analysis || !change.can_accept_as_confirmed) return;
    if (scopeSession.reviewDecisions[change.id] === 'accepted') return;

    const updated = applyAcceptedScopeChange({
      change,
      briefFields,
      deliverables,
    });

    const sourceMessage =
      scopeSession.result?.new_message ?? scopeSession.newMessage;
    const nextAcceptedRecords = appendAcceptedScopeChangeRecord(
      scopeSession.acceptedChanges ?? [],
      change,
      sourceMessage
    );

    const nextSuperseded =
      change.related_baseline_id &&
      (change.change_type === 'changed' ||
        change.change_type === 'conflict' ||
        change.change_type === 'potential_removal') &&
      !scopeSession.supersededBaselineIds.includes(change.related_baseline_id)
        ? [...scopeSession.supersededBaselineIds, change.related_baseline_id]
        : scopeSession.supersededBaselineIds;

    const nextScopeSession: ScopeChangeSessionState = {
      ...scopeSession,
      reviewDecisions: {
        ...scopeSession.reviewDecisions,
        [change.id]: 'accepted',
      },
      supersededBaselineIds: nextSuperseded,
      acceptedChanges: nextAcceptedRecords,
    };

    let approvalResetNotice = '';
    if (
      approvalState.status === 'approved' ||
      approvalState.status === 'awaiting_client_approval'
    ) {
      const transition = transitionApprovalStatus({
        currentState: approvalState,
        nextStatus: 'revision_requested',
        acceptedChangesCount: nextAcceptedRecords.length,
        approvalDate: '',
        approvalNotes: `Scope updated with newly accepted change ${change.id} ("${change.title}") — new revision and client re-approval required.`,
        activeRevision: latestChangeRequestRevision,
        existingHistory: approvalHistory,
      });

      if (transition.ok && transition.nextApprovalState && transition.historyEntry) {
        setApprovalState(transition.nextApprovalState);
        setApprovalHistory(
          appendApprovalHistory(approvalHistory, transition.historyEntry)
        );
        approvalResetNotice =
          ' Prior approval preserved in history; current status moved to Revision Requested for re-approval.';
      }
    }

    setBriefFields(updated.briefFields);
    setDeliverables(updated.deliverables);
    setScopeSession(nextScopeSession);
    setHasUnsavedChanges(true);
    setScopeActionNotice(
      `Accepted ${change.id} ("${change.title}") into Brief & Deliverables and recorded a new version snapshot.${approvalResetNotice}`
    );

    commitVersionSnapshot(
      projectId,
      versions,
      `Accepted scope change ${change.id}: ${change.title}`,
      analysis,
      unclearFindings,
      missingFindings,
      questions,
      updated.briefFields,
      updated.deliverables,
      analysis.original_request,
      nextScopeSession,
      impactAssessment,
      traceabilityState
    );
  };

  const handleRejectScopeChange = (change: DetectedScopeChange) => {
    setScopeSession((prev) => ({
      ...prev,
      reviewDecisions: {
        ...prev.reviewDecisions,
        [change.id]: 'rejected',
      },
    }));
    setHasUnsavedChanges(true);
    setScopeActionNotice(
      `Rejected ${change.id} ("${change.title}"). Your confirmed brief and checklist were not modified.`
    );
  };

  const handleKeepScopeChangeForClarification = (change: DetectedScopeChange) => {
    setScopeSession((prev) => ({
      ...prev,
      reviewDecisions: {
        ...prev.reviewDecisions,
        [change.id]: 'kept_for_clarification',
      },
    }));
    setHasUnsavedChanges(true);
    setScopeActionNotice(
      `Kept ${change.id} ("${change.title}") as unresolved for client clarification.`
    );
  };

  const handleUpdateImpactAssessment = (next: ScopeImpactAssessment) => {
    setImpactAssessment(next);
    setImpactExportError(null);
    setHasUnsavedChanges(true);
  };

  const handleSaveChangeRequestRevision = (revisionNote: string) => {
    if (!analysis || !changeRequestDoc) return;
    const calc = calculateImpactTotals(impactAssessment);
    if (!calc.isValid) {
      setImpactExportError(
        'Fix invalid impact estimate inputs before saving a Change Request revision.'
      );
      return;
    }

    let effectiveApprovalState = approvalState;
    if (
      (approvalState.status === 'approved' ||
        approvalState.status === 'awaiting_client_approval') &&
      hasUnsavedRevisionChanges
    ) {
      const transition = transitionApprovalStatus({
        currentState: approvalState,
        nextStatus: 'revision_requested',
        acceptedChangesCount: acceptedScopeChanges.length,
        approvalDate: '',
        approvalNotes:
          'Saved new Change Request revision with updated scope or estimates — re-approval required.',
        activeRevision: latestChangeRequestRevision,
        existingHistory: approvalHistory,
      });
      if (transition.ok && transition.nextApprovalState && transition.historyEntry) {
        effectiveApprovalState = transition.nextApprovalState;
        setApprovalState(effectiveApprovalState);
        setApprovalHistory(
          appendApprovalHistory(approvalHistory, transition.historyEntry)
        );
      }
    }

    const docForRevision = buildChangeRequestDocument({
      analysis,
      questions,
      deliverables,
      scopeSession,
      assessment: impactAssessment,
      approvalState: effectiveApprovalState,
      hasUnsavedRevisionChanges: false,
    });

    const { revisions: nextRevisions, created } = appendChangeRequestRevision({
      existing: changeRequestVersions,
      document: docForRevision,
      assessment: impactAssessment,
      revisionNote,
    });

    setChangeRequestVersions(nextRevisions);
    setHasUnsavedChanges(true);
    setImpactExportError(null);
    setImpactApprovalError(null);
    setImpactActionNotice(
      `Saved Change Request revision ${created.label} (append-only).`
    );

    commitVersionSnapshot(
      projectId,
      versions,
      `Saved Change Request revision ${created.label}`,
      analysis,
      unclearFindings,
      missingFindings,
      questions,
      briefFields,
      deliverables,
      analysis.original_request,
      scopeSession,
      impactAssessment,
      traceabilityState
    );
  };

  const handleExportChangeRequestPdf = async () => {
    if (!changeRequestDoc || isExportingChangeRequestPdf) return;
    if (!changeRequestDoc.impact.isValid) {
      setImpactExportError(
        'Fix invalid impact estimate inputs before exporting the Change Request PDF.'
      );
      return;
    }
    if (changeRequestDoc.newlyAcceptedChangeRecords.length === 0) {
      setImpactExportError(
        'Accept at least one scope change before exporting a Change Request PDF.'
      );
      return;
    }

    setIsExportingChangeRequestPdf(true);
    setImpactExportError(null);

    try {
      const latestRevLabel =
        latestChangeRequestRevision && !hasUnsavedRevisionChanges
          ? latestChangeRequestRevision.label
          : 'Working Draft';
      const payload = buildChangeRequestExportPayload(
        changeRequestDoc,
        latestRevLabel
      );
      const pdfBlob = await downloadChangeRequestPdf(payload);

      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'briefready-change-request.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setImpactActionNotice(
        `Exported briefready-change-request.pdf (${APPROVAL_STATUS_LABELS[changeRequestDoc.approvalStatus]} — does not automatically mark client-approved).`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setImpactExportError(err.message);
      } else {
        setImpactExportError(
          'Failed to generate Change Request PDF. Please try again.'
        );
      }
    } finally {
      setIsExportingChangeRequestPdf(false);
    }
  };

  const handleTransitionApproval = (
    nextStatus: ApprovalStatus,
    approvalDate: string,
    approvalNotes: string
  ) => {
    const result = transitionApprovalStatus({
      currentState: approvalState,
      nextStatus,
      acceptedChangesCount: acceptedScopeChanges.length,
      approvalDate,
      approvalNotes,
      activeRevision: latestChangeRequestRevision,
      hasUnsavedRevisionChanges,
      existingHistory: approvalHistory,
    });

    if (!result.ok || !result.nextApprovalState || !result.historyEntry) {
      setImpactApprovalError(
        result.error ?? 'Could not update approval status.'
      );
      return;
    }

    const nextHistory = appendApprovalHistory(
      approvalHistory,
      result.historyEntry
    );
    setApprovalState(result.nextApprovalState);
    setApprovalHistory(nextHistory);
    setImpactApprovalError(null);
    setHasUnsavedChanges(true);
    setImpactActionNotice(
      `Approval status manually updated to "${APPROVAL_STATUS_LABELS[nextStatus]}"${
        result.historyEntry.changeRequestVersionLabel
          ? ` for ${result.historyEntry.changeRequestVersionLabel}`
          : ''
      }.`
    );
  };

  const handleUpdateTraceabilityOverride = (
    requirementId: string,
    patch: Partial<RequirementTraceabilityOverride>,
    commitVersion = true
  ) => {
    if (!analysis) return;
    const nextTrace = updateRequirementOverride(
      traceabilityState,
      requirementId,
      patch
    );
    setTraceabilityState(nextTrace);
    setHasUnsavedChanges(true);

    if (commitVersion) {
      commitVersionSnapshot(
        projectId,
        versions,
        `Updated traceability for ${requirementId}`,
        analysis,
        unclearFindings,
        missingFindings,
        questions,
        briefFields,
        deliverables,
        analysis.original_request,
        scopeSession,
        impactAssessment,
        nextTrace
      );
    }
  };

  const handleResetTraceabilityOverride = (requirementId: string) => {
    if (!analysis) return;
    const { [requirementId]: _removed, ...remaining } = traceabilityState.overrides;
    const nextTrace: TraceabilityWorkspaceState = { overrides: remaining };
    setTraceabilityState(nextTrace);
    setHasUnsavedChanges(true);

    commitVersionSnapshot(
      projectId,
      versions,
      `Reset auto-mapping for ${requirementId}`,
      analysis,
      unclearFindings,
      missingFindings,
      questions,
      briefFields,
      deliverables,
      analysis.original_request,
      scopeSession,
      impactAssessment,
      nextTrace
    );
  };

  const handleManualSaveVersion = (): BriefVersionSnapshot[] => {
    if (!analysis) return versions;
    return commitVersionSnapshot(
      projectId,
      versions,
      'Saved manual brief edits',
      analysis,
      unclearFindings,
      missingFindings,
      questions,
      briefFields,
      deliverables,
      analysis.original_request,
      scopeSession,
      impactAssessment,
      traceabilityState
    );
  };

  const handleRestoreVersion = (snapshot: BriefVersionSnapshot) => {
    const nextUnclear = Array.isArray(snapshot.unclearFindings)
      ? snapshot.unclearFindings
      : Array.isArray(snapshot.analysis?.unclear)
        ? snapshot.analysis.unclear
        : [];
    const nextMissing = Array.isArray(snapshot.missingFindings)
      ? snapshot.missingFindings
      : Array.isArray(snapshot.analysis?.missing)
        ? snapshot.analysis.missing
        : [];
    const nextQuestions = Array.isArray(snapshot.questions) ? snapshot.questions : [];
    const nextBriefFields = Array.isArray(snapshot.briefFields)
      ? snapshot.briefFields
      : [];
    const nextDeliverables = Array.isArray(snapshot.deliverables)
      ? snapshot.deliverables
      : [];
    const nextScopeSession = snapshot.scopeSession ?? createEmptyScopeSession();
    const nextImpactAssessment =
      snapshot.impactAssessment ?? createEmptyImpactAssessment();
    const nextTraceabilityState =
      snapshot.traceabilityState ?? createEmptyTraceabilityState();

    setProjectId(snapshot.projectId || projectId);
    setRequestText(snapshot.requestText);
    setAnalysis(snapshot.analysis);
    setUnclearFindings(nextUnclear);
    setMissingFindings(nextMissing);
    setQuestions(nextQuestions);
    setAnswerDrafts({});
    setClarifyNotice(null);
    setBriefFields(nextBriefFields);
    setDeliverables(nextDeliverables);
    setScopeSession(nextScopeSession);
    setScopeErrorMessage(null);
    setScopeActionNotice(null);
    setImpactAssessment(nextImpactAssessment);
    setTraceabilityState(nextTraceabilityState);

    // Append-only `changeRequestVersions` and `approvalHistory` are deliberately
    // preserved when restoring an earlier brief snapshot. If active state was
    // Approved or Awaiting Client Approval and the restored snapshot diverges
    // from the latest saved CR revision, log a Revision Requested transition.
    if (
      latestChangeRequestRevision &&
      (approvalState.status === 'approved' ||
        approvalState.status === 'awaiting_client_approval')
    ) {
      const restoredAcceptedRecords =
        getAcceptedScopeChangeRecords(nextScopeSession);
      const diverged = hasChangeRequestDivergedFromRevision({
        latestRevision: latestChangeRequestRevision,
        acceptedRecords: restoredAcceptedRecords,
        assessment: nextImpactAssessment,
      });
      if (diverged) {
        const transition = transitionApprovalStatus({
          currentState: approvalState,
          nextStatus: 'revision_requested',
          acceptedChangesCount: restoredAcceptedRecords.length,
          approvalDate: '',
          approvalNotes: `Restored brief ${snapshot.label} — working scope or estimates differ from ${latestChangeRequestRevision.label}; re-approval required.`,
          activeRevision: latestChangeRequestRevision,
          existingHistory: approvalHistory,
        });
        if (
          transition.ok &&
          transition.nextApprovalState &&
          transition.historyEntry
        ) {
          setApprovalState(transition.nextApprovalState);
          setApprovalHistory(
            appendApprovalHistory(approvalHistory, transition.historyEntry)
          );
        }
      }
    }

    setHasUnsavedChanges(true);

    commitVersionSnapshot(
      snapshot.projectId || projectId,
      versions,
      `Restored ${snapshot.label}`,
      snapshot.analysis,
      nextUnclear,
      nextMissing,
      nextQuestions,
      nextBriefFields,
      nextDeliverables,
      snapshot.requestText,
      nextScopeSession,
      nextImpactAssessment,
      nextTraceabilityState
    );
  };

  const handleSaveDraftInBrowser = () => {
    if (!analysis) return;
    const latestVersions = handleManualSaveVersion();
    const nowIso = new Date().toISOString();
    const draft: SavedDraft = {
      projectId,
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
      versions: latestVersions,
      scopeSession,
      impactAssessment,
      approvalState,
      changeRequestVersions,
      approvalHistory,
      traceabilityState,
    };
    const res = saveNamedDraft(draft);
    if (res.ok) {
      setSavedDraftAt(nowIso);
      setHasUnsavedChanges(false);
      setStorageError(null);
    } else {
      setStorageError(res.error ?? 'Could not save draft.');
    }
  };

  const handleResumeSavedDraft = () => {
    const res = loadNamedDraft();
    if (!res.ok || !res.data) {
      if (res.error) setStorageError(res.error);
      if (res.recoveredRequestText && !requestText.trim()) {
        setRequestText(res.recoveredRequestText);
        setAnalysis(null);
        setView('workspace');
      }
      setSavedDraftAt(null);
      return;
    }
    const draft = res.data;
    setProjectId(draft.projectId);
    setRequestText(draft.requestText);
    setAnalysis(draft.analysis);
    setUnclearFindings(Array.isArray(draft.analysis.unclear) ? draft.analysis.unclear : []);
    setMissingFindings(Array.isArray(draft.analysis.missing) ? draft.analysis.missing : []);
    setQuestions(Array.isArray(draft.questions) ? draft.questions : []);
    setAnswerDrafts({});
    setClarifyNotice(null);
    setBriefFields(Array.isArray(draft.briefFields) ? draft.briefFields : []);
    setDeliverables(Array.isArray(draft.deliverables) ? draft.deliverables : []);
    setVersions(Array.isArray(draft.versions) ? draft.versions : []);
    setScopeSession(draft.scopeSession ?? createEmptyScopeSession());
    setScopeErrorMessage(null);
    setScopeActionNotice(null);
    setImpactAssessment(draft.impactAssessment ?? createEmptyImpactAssessment());
    setApprovalState(draft.approvalState ?? createInitialApprovalState());
    setChangeRequestVersions(
      Array.isArray(draft.changeRequestVersions) ? draft.changeRequestVersions : []
    );
    setApprovalHistory(
      Array.isArray(draft.approvalHistory) ? draft.approvalHistory : []
    );
    setTraceabilityState(draft.traceabilityState ?? createEmptyTraceabilityState());
    setImpactExportError(null);
    setImpactActionNotice(null);
    setImpactApprovalError(null);
    setActiveTab(draft.reviewTab);
    setView('workspace');
    setHasUnsavedChanges(false);
    setErrorMessage(null);
    setStorageError(res.error ?? null);
  };

  const handleDiscardSavedDraft = () => {
    discardNamedDraft();
    setSavedDraftAt(null);
  };

  const performFreshReset = () => {
    setShowDiscardModal(false);
    setProjectId(createProjectId());
    setAnalysis(null);
    setUnclearFindings([]);
    setMissingFindings([]);
    setQuestions([]);
    setAnswerDrafts({});
    setClarifyNotice(null);
    setBriefFields([]);
    setDeliverables([]);
    setVersions([]);
    setScopeSession(createEmptyScopeSession());
    setScopeErrorMessage(null);
    setScopeActionNotice(null);
    setImpactAssessment(createEmptyImpactAssessment());
    setApprovalState(createInitialApprovalState());
    setChangeRequestVersions([]);
    setApprovalHistory([]);
    setTraceabilityState(createEmptyTraceabilityState());
    setImpactExportError(null);
    setImpactActionNotice(null);
    setImpactApprovalError(null);
    clearActiveWorkspace();
    setRequestText('');
    setHasUnsavedChanges(false);
    setAutosaveStatus('idle');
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

  const pendingScopeChangeCount = scopeSession.result
    ? scopeSession.result.changes.filter(
        (c) => (scopeSession.reviewDecisions[c.id] ?? 'pending') === 'pending'
      ).length
    : 0;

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
        pendingScopeChangeCount={pendingScopeChangeCount}
        acceptedScopeChangeCount={acceptedScopeChanges.length}
        traceabilityGapCount={traceabilityResult?.gaps.length ?? 0}
        hasUnsavedChanges={hasUnsavedChanges}
        savedDraftAt={savedDraftAt}
        autosaveStatus={autosaveStatus}
        storageError={storageError}
        onGoHome={handleGoHome}
        onNewAnalysis={handleNewRequestClick}
        onSaveDraft={handleSaveDraftInBrowser}
        onSelectTab={setActiveTab}
      />

      {!analysis && (
        <PastePage
          requestText={requestText}
          isLoading={isLoading}
          progressStage={progressStage}
          progressMessage={progressMessage}
          elapsedSeconds={elapsedSeconds}
          errorMessage={errorMessage}
          lastWasDemo={lastWasDemo}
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

      {analysis && (activeTab === 'findings' || activeTab === 'questions') && (
        <ReviewPage
          analysis={analysis}
          unclearFindings={unclearFindings}
          missingFindings={missingFindings}
          activeMode={activeTab === 'questions' ? 'questions' : 'findings'}
          questions={questions}
          answerDrafts={answerDrafts}
          evaluatingQuestionId={evaluatingQuestionId}
          clarifyNotice={clarifyNotice}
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
          unclearFindings={unclearFindings}
          missingFindings={missingFindings}
          briefFields={briefFields}
          deliverables={deliverables}
          questions={questions}
          liveResolvedCount={liveCompleteness.resolvedCount}
          versions={versions}
          onUpdateBriefFields={handleUpdateBriefFields}
          onUpdateDeliverables={handleUpdateDeliverables}
          onSaveVersion={handleManualSaveVersion}
          onRestoreVersion={handleRestoreVersion}
        />
      )}

      {analysis && activeTab === 'scope' && (
        <ScopeChangesPanel
          baselineItems={scopeBaseline}
          scopeSession={scopeSession}
          isComparing={isComparingScope}
          errorMessage={scopeErrorMessage}
          actionNotice={scopeActionNotice}
          onChangeNewMessage={(val) => {
            setScopeSession((prev) => ({ ...prev, newMessage: val }));
            if (scopeErrorMessage) setScopeErrorMessage(null);
          }}
          onCompare={handleCompareScope}
          onClearResults={() => {
            setScopeSession((prev) => ({
              ...createEmptyScopeSession(),
              acceptedChanges: prev.acceptedChanges ?? [],
              supersededBaselineIds: prev.supersededBaselineIds,
            }));
            setScopeErrorMessage(null);
            setScopeActionNotice(null);
          }}
          onAcceptChange={handleAcceptScopeChange}
          onRejectChange={handleRejectScopeChange}
          onKeepForClarification={handleKeepScopeChangeForClarification}
          onGoToBrief={() => setActiveTab('brief')}
          onGoToQuestions={() => setActiveTab('questions')}
          onGoToImpact={() => setActiveTab('impact')}
        />
      )}

      {analysis && activeTab === 'impact' && changeRequestDoc && (
        <ScopeImpactPanel
          acceptedChanges={acceptedScopeChanges}
          changeRequestDoc={changeRequestDoc}
          assessment={impactAssessment}
          briefHints={briefHints}
          approvalState={approvalState}
          approvalHistory={approvalHistory}
          changeRequestVersions={changeRequestVersions}
          hasUnsavedRevisionChanges={hasUnsavedRevisionChanges}
          latestApprovedEvent={latestApprovedEvent}
          isExportingPdf={isExportingChangeRequestPdf}
          exportError={impactExportError}
          actionNotice={impactActionNotice}
          approvalError={impactApprovalError}
          onUpdateAssessment={handleUpdateImpactAssessment}
          onSaveRevision={handleSaveChangeRequestRevision}
          onExportPdf={handleExportChangeRequestPdf}
          onTransitionApproval={handleTransitionApproval}
          onGoToScopeChanges={() => setActiveTab('scope')}
        />
      )}

      {analysis && activeTab === 'traceability' && traceabilityResult && (
        <TraceabilityPanel
          traceability={traceabilityResult}
          briefFields={briefFields}
          deliverables={deliverables}
          isDemo={analysis.is_demo}
          onUpdateOverride={handleUpdateTraceabilityOverride}
          onResetOverride={handleResetTraceabilityOverride}
          onGoToQuestions={() => setActiveTab('questions')}
          onGoToBrief={() => setActiveTab('brief')}
          onGoToScopeChanges={() => setActiveTab('scope')}
        />
      )}

      {showDiscardModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-modal-title"
          className="fixed inset-0 z-50 bg-charcoal/50 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full bg-cream border border-umber/30 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-plum">
                <AlertTriangle className="w-5 h-5 text-terracotta shrink-0" aria-hidden="true" />
                <h2 id="discard-modal-title" className="text-base font-semibold">
                  Discard unsaved edits?
                </h2>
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
              will clear the current active workspace so nothing leaks into the next
              project.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  handleSaveDraftInBrowser();
                  performFreshReset();
                }}
                className="px-3.5 py-2 min-h-[38px] rounded-md border border-plum/30 bg-parchment hover:bg-parchment/70 text-plum text-xs font-medium"
              >
                Save draft &amp; start fresh
              </button>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="px-3.5 py-2 min-h-[38px] rounded-md border border-umber/25 text-charcoal text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={performFreshReset}
                className="px-4 py-2 min-h-[38px] rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-medium"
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