import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  HelpCircle,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Plus,
  PlusCircle,
  RotateCcw,
  SquareDashedBottom,
  Trash2,
} from 'lucide-react';
import type {
  AnalyzeResponse,
  CategoryCompleteness,
  ClarificationQuestion,
  ClarificationStatus,
  Finding,
  Priority,
} from '../types/analysis';
import {
  buildClarificationContext,
  classifyClarificationAnswer,
  createFollowUpQuestion,
  getQuestionStatus,
} from '../utils/clarification';

type FindingFilter = 'all' | 'confirmed' | 'unclear' | 'missing';
type QuestionFilter = 'all' | 'open' | 'resolved';

interface ReviewPageProps {
  analysis: AnalyzeResponse;
  unclearFindings: Finding[];
  missingFindings: Finding[];
  activeMode: 'findings' | 'questions';
  questions: ClarificationQuestion[];
  answerDrafts: Record<string, string>;
  evaluatingQuestionId?: string | null;
  clarifyNotice?: string | null;
  liveCategories: CategoryCompleteness[];
  liveResolvedCount: number;
  onChangeAnswerDraft: (questionId: string, value: string) => void;
  onUpdateQuestions: (next: ClarificationQuestion[]) => void;
  onSubmitQuestionAnswer: (
    questionId: string,
    answerText: string,
    intent: 'note' | 'confirm'
  ) => Promise<void> | void;
  onReopenQuestion: (questionId: string) => void;
  onGoToQuestions: () => void;
  onGoToCopy: () => void;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  confirmedIds: string[];
  unclearIds: string[];
}

function buildHighlightedSegments(
  text: string,
  confirmed: Finding[],
  unclear: Finding[]
): TextSegment[] {
  const boundaries = new Set<number>([0, text.length]);
  const validSpans: { id: string; status: 'confirmed' | 'unclear'; start: number; end: number }[] =
    [];

  for (const item of [...confirmed, ...unclear]) {
    if (
      item.evidence &&
      item.evidence.verified &&
      item.evidence.start >= 0 &&
      item.evidence.end <= text.length &&
      item.evidence.start < item.evidence.end
    ) {
      boundaries.add(item.evidence.start);
      boundaries.add(item.evidence.end);
      validSpans.push({
        id: item.id,
        status: item.status === 'confirmed' ? 'confirmed' : 'unclear',
        start: item.evidence.start,
        end: item.evidence.end,
      });
    }
  }

  const sorted = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (start === end) continue;

    const covering = validSpans.filter((s) => s.start <= start && s.end >= end);
    segments.push({
      text: text.slice(start, end),
      start,
      end,
      confirmedIds: covering.filter((s) => s.status === 'confirmed').map((s) => s.id),
      unclearIds: covering.filter((s) => s.status === 'unclear').map((s) => s.id),
    });
  }

  return segments;
}

function PriorityBadge({ priority }: { priority: Priority }) {
  const styles: Record<Priority, string> = {
    high: 'bg-terracotta/15 text-umber border-terracotta/40',
    medium: 'bg-muted-rose/45 text-umber border-umber/25',
    low: 'bg-parchment text-charcoal/80 border-umber/20',
  };
  const label = priority.charAt(0).toUpperCase() + priority.slice(1);
  return (
    <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${styles[priority]}`}>
      {label}
    </span>
  );
}

function QuestionStatusBadge({ status }: { status: ClarificationStatus }) {
  const config: Record<ClarificationStatus, { label: string; style: string }> = {
    awaiting_answer: {
      label: 'Awaiting answer',
      style: 'bg-parchment text-umber border-terracotta/40',
    },
    answer_received_unresolved: {
      label: 'Saved note — unresolved',
      style: 'bg-muted-rose/40 text-umber border-umber/35',
    },
    needs_clarification: {
      label: 'Needs clarification',
      style: 'bg-muted-rose/55 text-umber border-terracotta/45',
    },
    decision_confirmed: {
      label: 'Decision confirmed',
      style: 'bg-plum text-cream border-plum',
    },
  };
  const { label, style } = config[status];
  return (
    <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${style}`}>
      {label}
    </span>
  );
}

export default function ReviewPage({
  analysis,
  unclearFindings,
  missingFindings,
  activeMode,
  questions,
  answerDrafts,
  evaluatingQuestionId = null,
  clarifyNotice = null,
  liveCategories,
  liveResolvedCount,
  onChangeAnswerDraft,
  onUpdateQuestions,
  onSubmitQuestionAnswer,
  onReopenQuestion,
  onGoToQuestions,
  onGoToCopy,
}: ReviewPageProps) {
  const allFindings = [...analysis.confirmed, ...unclearFindings, ...missingFindings];
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(
    analysis.confirmed[0]?.id ?? unclearFindings[0]?.id ?? null
  );
  const [findingFilter, setFindingFilter] = useState<FindingFilter>('all');
  const [questionFilter, setQuestionFilter] = useState<QuestionFilter>('all');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingAnswerId, setEditingAnswerId] = useState<string | null>(null);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionReason, setNewQuestionReason] = useState('');
  const [newQuestionPriority, setNewQuestionPriority] = useState<Priority>('medium');

  const displayText = analysis.original_request;
  const segments = buildHighlightedSegments(displayText, analysis.confirmed, unclearFindings);
  const selectedFinding = allFindings.find((f) => f.id === selectedFindingId) ?? null;

  const openQuestionsCount = questions.filter(
    (q) => getQuestionStatus(q) !== 'decision_confirmed'
  ).length;
  const resolvedQuestionsCount = questions.length - openQuestionsCount;

  const nestedNote = (() => {
    for (const u of unclearFindings) {
      if (!u.evidence?.verified) continue;
      for (const c of analysis.confirmed) {
        if (!c.evidence?.verified) continue;
        if (
          u.evidence.start >= c.evidence.start &&
          u.evidence.end <= c.evidence.end &&
          (u.evidence.start > c.evidence.start || u.evidence.end < c.evidence.end)
        ) {
          return {
            innerQuote: u.evidence.quote,
            outerQuote: c.evidence.quote,
          };
        }
      }
    }
    return null;
  })();

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setCopyFeedback('Copied to clipboard.');
      setTimeout(() => {
        setCopiedKey(null);
        setCopyFeedback(null);
      }, 2000);
    } catch {
      setCopyFeedback('Could not access clipboard. Please select and copy manually.');
    }
  };

  const handleCopyAllQuestions = () => {
    const formatted = questions
      .map((q, idx) => {
        const status = getQuestionStatus(q);
        const tag =
          status === 'decision_confirmed'
            ? ` [CONFIRMED: ${q.answer}]`
            : q.answer.trim()
              ? ` [UNRESOLVED NOTE: ${q.answer}]`
              : '';
        return `${idx + 1}. [${q.priority.toUpperCase()}] ${q.question}${tag}`;
      })
      .join('\n');
    handleCopyText('all-questions', formatted);
  };

  const handleSaveEditQuestion = (id: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    onUpdateQuestions(
      questions.map((q) => (q.id === id ? { ...q, question: trimmed } : q))
    );
    setEditingQuestionId(null);
    setEditingText('');
  };

  const handleDeleteQuestion = (id: string) => {
    onUpdateQuestions(questions.filter((q) => q.id !== id));
  };

  const handleAddQuestion = () => {
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    let nextNum = questions.length + 1;
    const allIds = new Set(questions.map((q) => q.id));
    while (allIds.has(`Q${nextNum}-custom`)) {
      nextNum += 1;
    }
    const newItem: ClarificationQuestion = {
      id: `Q${nextNum}-custom`,
      question: trimmed,
      reason: newQuestionReason.trim() || 'Added by developer during review.',
      finding_ids: [],
      category: 'features',
      priority: newQuestionPriority,
      answer: '',
      resolved: false,
      clarification_status: 'awaiting_answer',
      clarification_note: null,
      history: [],
    };
    onUpdateQuestions([...questions, newItem]);
    setNewQuestionText('');
    setNewQuestionReason('');
    setNewQuestionPriority('medium');
    setShowAddForm(false);
  };

  const handleCreateFollowUpQuestion = (
    parent: ClarificationQuestion,
    followUpText: string,
    missingParts: string[],
    partialAnswer: string
  ) => {
    const { questions: nextList, createdQuestion } = createFollowUpQuestion(
      questions,
      parent.id,
      followUpText,
      missingParts,
      partialAnswer
    );
    if (!createdQuestion) {
      setCopyFeedback('This follow-up question already exists under ' + parent.id + '.');
      setTimeout(() => setCopyFeedback(null), 2200);
      return;
    }
    onUpdateQuestions(nextList);
    setCopyFeedback(`Added follow-up question ${createdQuestion.id} linked to ${parent.id}.`);
    setTimeout(() => setCopyFeedback(null), 2500);
  };

  const handleSelectFromText = (findingId: string) => {
    setSelectedFindingId(findingId);
    setFindingFilter('all');
    setTimeout(() => {
      document.getElementById(`finding-${findingId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }, 40);
  };

  if (activeMode === 'questions') {
    const grouped: { priority: Priority; label: string; hint: string }[] = [
      {
        priority: 'high',
        label: 'High priority',
        hint: 'Ask first — blocks project scope, deadline, or acceptance',
      },
      {
        priority: 'medium',
        label: 'Medium priority',
        hint: 'Needed for design direction and content planning',
      },
      {
        priority: 'low',
        label: 'Low priority',
        hint: 'Operational and post-launch details',
      },
    ];

    const filteredQuestions = questions.filter((q) => {
      const confirmed = getQuestionStatus(q) === 'decision_confirmed';
      if (questionFilter === 'open') return !confirmed;
      if (questionFilter === 'resolved') return confirmed;
      return true;
    });

    return (
      <main
        role="tabpanel"
        id="panel-questions"
        aria-labelledby="tab-questions"
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Prioritized Questions */}
          <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl flex flex-col overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-umber/15 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold text-plum">
                    Clarification questions for the client
                  </h1>
                  <p className="mt-1 text-xs text-charcoal/75 leading-relaxed">
                    <strong>Save note</strong> stores a tentative reply while keeping the
                    brief marked &ldquo;To be confirmed&rdquo;.{' '}
                    <strong>Confirm decision</strong> verifies the answer with backend
                    rules and updates the project brief.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-md border border-plum/25 bg-parchment/60 hover:bg-parchment text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add question</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyAllQuestions}
                    disabled={questions.length === 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-md bg-terracotta hover:bg-umber disabled:opacity-50 text-cream text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                  >
                    {copiedKey === 'all-questions' ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copiedKey === 'all-questions' ? 'Copied!' : 'Copy questions'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All questions', count: questions.length },
                    { id: 'open', label: 'Open / Unresolved', count: openQuestionsCount },
                    { id: 'resolved', label: 'Confirmed', count: resolvedQuestionsCount },
                  ] as { id: QuestionFilter; label: string; count: number }[]
                ).map((tab) => {
                  const active = questionFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQuestionFilter(tab.id)}
                      className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                        active
                          ? 'bg-plum text-cream'
                          : 'bg-parchment/65 text-charcoal/80 hover:bg-parchment hover:text-plum'
                      }`}
                    >
                      {tab.label}{' '}
                      <span className={`font-mono ml-1 ${active ? 'text-cream/80' : 'text-umber'}`}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(copyFeedback || clarifyNotice) && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-xs text-plum bg-parchment/80 border border-plum/20 rounded px-3 py-1.5"
                >
                  {copyFeedback || clarifyNotice}
                </p>
              )}

              {showAddForm && (
                <div className="p-4 rounded-lg border border-plum/25 bg-parchment/50 space-y-3">
                  <p className="text-xs font-semibold text-plum">Add custom question</p>
                  <input
                    type="text"
                    aria-label="Custom question text"
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Write a clear, specific question for the client..."
                    className="w-full px-3 py-2 text-sm rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      aria-label="Reason question matters"
                      value={newQuestionReason}
                      onChange={(e) => setNewQuestionReason(e.target.value)}
                      placeholder="Why this matters (optional)"
                      className="sm:col-span-2 px-3 py-2 text-xs rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                    />
                    <select
                      aria-label="Question priority"
                      value={newQuestionPriority}
                      onChange={(e) => setNewQuestionPriority(e.target.value as Priority)}
                      className="px-3 py-2 text-xs rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                    >
                      <option value="high">High priority</option>
                      <option value="medium">Medium priority</option>
                      <option value="low">Low priority</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddQuestion}
                      className="px-3.5 py-2 min-h-[36px] rounded bg-plum text-cream text-xs font-medium"
                    >
                      Save question
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-2 min-h-[36px] text-xs text-umber"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-6 space-y-6 lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto editorial-scroll">
              {filteredQuestions.length === 0 ? (
                <div className="py-8 px-4 text-center border border-dashed border-umber/25 rounded-lg space-y-2">
                  <p className="text-sm font-medium text-plum">
                    {questionFilter === 'open'
                      ? 'All clarification questions have confirmed decisions.'
                      : questionFilter === 'resolved'
                        ? 'No questions have been confirmed yet.'
                        : 'No clarification questions right now.'}
                  </p>
                  <p className="text-xs text-charcoal/70">
                    {questionFilter === 'open'
                      ? 'Proceed to Brief & Checklist to review the updated brief and export a PDF.'
                      : questionFilter === 'resolved'
                        ? 'Switch to All questions or Open / Unresolved to answer and confirm client decisions.'
                        : 'Click "Add question" above or continue to Brief & Checklist.'}
                  </p>
                </div>
              ) : (
                grouped.map((group) => {
                  const items = filteredQuestions.filter(
                    (q) => q.priority === group.priority
                  );
                  if (items.length === 0) return null;

                  return (
                    <div key={group.priority}>
                      <div
                        className={`flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b ${
                          group.priority === 'high'
                            ? 'border-terracotta/35'
                            : 'border-plum/20'
                        }`}
                      >
                        <h2
                          className={`text-xs font-semibold uppercase tracking-wider ${
                            group.priority === 'high' ? 'text-umber' : 'text-plum'
                          }`}
                        >
                          {group.label}{' '}
                          <span className="font-mono text-umber ml-1">{items.length}</span>
                        </h2>
                        <span className="text-[11px] text-charcoal/65">{group.hint}</span>
                      </div>

                      <div className="divide-y divide-umber/15">
                        {items.map((q) => {
                          const qStatus = getQuestionStatus(q);
                          const isConfirmed = qStatus === 'decision_confirmed';
                          const isEditingAnswer = editingAnswerId === q.id;
                          const isEvaluatingThis = evaluatingQuestionId === q.id;
                          const currentDraft = answerDrafts[q.id] ?? q.answer ?? '';
                          const ctx = buildClarificationContext(analysis, questions, q);
                          const evaluation = classifyClarificationAnswer(
                            q,
                            currentDraft,
                            ctx
                          );
                          const hasDraftText = currentDraft.trim().length > 0;
                          const historyEntries = q.history ?? [];
                          const historyOpen = Boolean(expandedHistoryIds[q.id]);
                          const isChildFollowUp = Boolean(q.parent_question_id);

                          const effectiveReason = !evaluation.canConfirm
                            ? evaluation.reason
                            : !isConfirmed && q.clarification_note && currentDraft.trim() === q.answer.trim()
                              ? q.clarification_note
                              : null;

                          const effectiveFollowUp =
                            evaluation.followUpQuestion ??
                            (!isConfirmed && currentDraft.trim() === q.answer.trim()
                              ? q.follow_up_question ?? null
                              : null);

                          return (
                            <div
                              key={q.id}
                              className={`py-4 space-y-2.5 ${
                                isChildFollowUp
                                  ? 'ml-2 sm:ml-4 pl-2.5 sm:pl-3.5 border-l-2 border-plum/30 bg-parchment/25 rounded-r-md pr-2'
                                  : group.priority === 'high' && !isConfirmed
                                    ? 'pl-2.5 sm:pl-3 border-l-2 border-terracotta/60 -ml-2.5 sm:-ml-3'
                                    : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2 sm:gap-2.5 flex-1 min-w-0">
                                  <span className="font-mono text-xs text-umber pt-0.5 shrink-0">
                                    {q.id}
                                  </span>
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <QuestionStatusBadge status={qStatus} />
                                      {q.parent_question_id && (
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-plum/10 text-plum border border-plum/25">
                                          Follow-up to {q.parent_question_id}
                                        </span>
                                      )}
                                      {(evaluation.isContradictory || q.is_contradictory) &&
                                        !isConfirmed && (
                                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-terracotta text-cream">
                                            Contradiction
                                          </span>
                                        )}
                                      {(evaluation.isIncomplete || q.is_incomplete) &&
                                        !isConfirmed &&
                                        hasDraftText && (
                                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border border-terracotta/40 text-umber bg-parchment">
                                            Incomplete
                                          </span>
                                        )}
                                      {q.finding_ids.map((fid) => (
                                        <span
                                          key={fid}
                                          className="px-1.5 py-0.5 rounded border border-umber/25 bg-parchment/70 font-mono text-[10px] text-plum"
                                        >
                                          Resolves {fid}
                                        </span>
                                      ))}
                                    </div>

                                    {editingQuestionId === q.id ? (
                                      <div className="space-y-2 pt-1">
                                        <textarea
                                          rows={2}
                                          aria-label={`Edit question ${q.id}`}
                                          value={editingText}
                                          onChange={(e) => setEditingText(e.target.value)}
                                          className="w-full p-2 text-sm rounded border border-plum bg-parchment/40 focus:outline-none"
                                        />
                                        <div className="flex gap-2">
                                          <button
                                            type="button"
                                            onClick={() => handleSaveEditQuestion(q.id)}
                                            className="px-3 py-1.5 min-h-[34px] rounded bg-plum text-cream text-xs"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingQuestionId(null)}
                                            className="px-3 py-1.5 min-h-[34px] text-xs text-umber"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-sm font-medium text-charcoal leading-relaxed break-words">
                                        {q.question}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    aria-label={`Copy question ${q.id}`}
                                    title="Copy question"
                                    onClick={() => handleCopyText(q.id, q.question)}
                                    className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded hover:bg-parchment text-umber hover:text-plum focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                  >
                                    {copiedKey === q.id ? (
                                      <Check className="w-3.5 h-3.5 text-plum" aria-hidden="true" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Edit question ${q.id}`}
                                    title="Edit question text"
                                    onClick={() => {
                                      setEditingQuestionId(q.id);
                                      setEditingText(q.question);
                                    }}
                                    className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded hover:bg-parchment text-umber hover:text-plum focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete question ${q.id}`}
                                    title="Delete question"
                                    onClick={() => handleDeleteQuestion(q.id)}
                                    className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded hover:bg-muted-rose/50 text-umber hover:text-terracotta focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>

                              <p className="pl-2 sm:pl-7 text-xs text-charcoal/70 break-words">
                                {q.reason}
                              </p>

                              {!isConfirmed &&
                                q.unresolved_parts &&
                                q.unresolved_parts.length > 0 && (
                                  <p className="pl-2 sm:pl-7 text-[11px] text-umber font-medium">
                                    Unresolved parts: {q.unresolved_parts.join(', ')}
                                  </p>
                                )}

                              <div className="pl-2 sm:pl-7 space-y-2">
                                {isConfirmed && !isEditingAnswer ? (
                                  <div className="p-3 rounded-md bg-parchment/75 border border-plum/25 flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs min-w-0">
                                      <span className="font-semibold text-plum">
                                        Confirmed decision (synced to brief):{' '}
                                      </span>
                                      <span className="text-sm font-medium text-charcoal break-words">
                                        {q.answer}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onChangeAnswerDraft(
                                            q.id,
                                            q.answer.split(' | Follow-up ')[0].trim()
                                          );
                                          setEditingAnswerId(q.id);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded border border-plum/25 bg-cream hover:bg-parchment text-xs text-plum font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                      >
                                        <Pencil className="w-3 h-3" aria-hidden="true" />
                                        <span>Edit answer</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onReopenQuestion(q.id)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded border border-umber/30 bg-cream hover:bg-parchment text-xs text-umber font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                      >
                                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                        <span>Reopen</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        type="text"
                                        disabled={isEvaluatingThis}
                                        aria-label={`Answer for ${q.id}`}
                                        value={currentDraft}
                                        onChange={(e) =>
                                          onChangeAnswerDraft(q.id, e.target.value)
                                        }
                                        placeholder="Enter client's concrete response..."
                                        className="flex-1 min-w-0 px-3 py-2 min-h-[38px] text-xs rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum disabled:opacity-60"
                                      />
                                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          disabled={!hasDraftText || isEvaluatingThis}
                                          onClick={async () => {
                                            await onSubmitQuestionAnswer(
                                              q.id,
                                              currentDraft,
                                              'note'
                                            );
                                            setEditingAnswerId(null);
                                          }}
                                          title="Save as an unresolved note without marking this decision confirmed in the brief"
                                          className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded border border-umber/35 bg-cream hover:bg-parchment disabled:opacity-40 disabled:cursor-not-allowed text-umber text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                        >
                                          <Bookmark className="w-3 h-3" aria-hidden="true" />
                                          <span>Save note</span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={!evaluation.canConfirm || isEvaluatingThis}
                                          onClick={async () => {
                                            await onSubmitQuestionAnswer(
                                              q.id,
                                              currentDraft,
                                              'confirm'
                                            );
                                            setEditingAnswerId(null);
                                          }}
                                          title={
                                            evaluation.canConfirm
                                              ? 'Evaluate with backend and confirm this settled decision in the project brief'
                                              : evaluation.reason ||
                                                'Enter a concrete decision to confirm'
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed text-cream text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                                        >
                                          {isEvaluatingThis ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                          ) : (
                                            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                                          )}
                                          <span>
                                            {isEvaluatingThis
                                              ? 'Checking...'
                                              : 'Confirm decision'}
                                          </span>
                                        </button>

                                        {isEditingAnswer && (
                                          <button
                                            type="button"
                                            onClick={() => setEditingAnswerId(null)}
                                            className="px-2 py-2 min-h-[38px] text-xs text-umber"
                                          >
                                            Cancel
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {hasDraftText && evaluation.canConfirm && !isConfirmed && (
                                      <p className="text-[11px] text-plum bg-parchment/75 border border-plum/20 rounded px-2.5 py-1.5 flex items-center gap-1.5">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span>
                                          Evaluation passed: specific and consistent with
                                          confirmed scope. Click{' '}
                                          <strong>Confirm decision</strong> to update the
                                          brief, or <strong>Save note</strong> to keep it
                                          tentative.
                                        </span>
                                      </p>
                                    )}

                                    {hasDraftText && effectiveReason && (
                                      <div className="p-2.5 rounded-md bg-muted-rose/30 border border-terracotta/35 space-y-1.5">
                                        <p className="text-[11px] text-umber font-medium flex items-start gap-1.5 leading-relaxed">
                                          <AlertTriangle
                                            className="w-3.5 h-3.5 text-terracotta shrink-0 mt-0.5"
                                            aria-hidden="true"
                                          />
                                          <span className="break-words">{effectiveReason}</span>
                                        </p>
                                        {effectiveFollowUp && !isChildFollowUp && (
                                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-terracotta/20 text-[11px]">
                                            <span className="text-charcoal/85 break-words">
                                              <strong className="text-plum">Suggested follow-up:</strong>{' '}
                                              {effectiveFollowUp}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleCreateFollowUpQuestion(
                                                  q,
                                                  effectiveFollowUp,
                                                  evaluation.missingParts,
                                                  currentDraft
                                                )
                                              }
                                              className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[32px] rounded bg-cream border border-plum/30 text-plum font-medium hover:bg-parchment shrink-0"
                                            >
                                              <PlusCircle className="w-3 h-3" aria-hidden="true" />
                                              <span>Add follow-up</span>
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {!hasDraftText && q.answer && q.clarification_note && (
                                      <p className="text-[11px] text-umber break-words">
                                        Saved note: &ldquo;{q.answer}&rdquo; — {q.clarification_note}
                                      </p>
                                    )}
                                  </>
                                )}

                                {historyEntries.length > 0 && (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedHistoryIds((prev) => ({
                                          ...prev,
                                          [q.id]: !prev[q.id],
                                        }))
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-umber hover:text-plum py-1"
                                    >
                                      <History className="w-3 h-3" aria-hidden="true" />
                                      <span>
                                        {historyOpen
                                          ? 'Hide clarification history'
                                          : `Clarification history (${historyEntries.length})`}
                                      </span>
                                    </button>
                                    {historyOpen && (
                                      <ol className="mt-1.5 pl-3 border-l border-umber/25 space-y-1.5 text-[11px] text-charcoal/80">
                                        {historyEntries.map((entry, idx) => (
                                          <li key={idx} className="break-words">
                                            <span className="font-mono text-[10px] text-umber">
                                              {new Date(entry.timestamp).toLocaleTimeString([], {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                              })}
                                            </span>{' '}
                                            <strong className="text-plum">
                                              [{entry.status.replace(/_/g, ' ')}]
                                            </strong>{' '}
                                            &ldquo;{entry.answer}&rdquo;
                                          </li>
                                        ))}
                                      </ol>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <aside className="lg:col-span-5">
            <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-umber/15">
                <h2 className="text-sm font-semibold text-plum">
                  Decision categories
                </h2>
                <span className="font-mono text-xs text-umber">
                  {liveResolvedCount} of {analysis.completeness.total_count} settled
                </span>
              </div>

              <div className="divide-y divide-umber/15">
                {liveCategories.map((cat) => (
                  <div
                    key={cat.category}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-charcoal">{cat.label}</p>
                      {cat.finding_ids.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {cat.finding_ids.map((fid) => (
                            <span
                              key={fid}
                              className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-parchment border border-umber/20 text-plum"
                            >
                              {fid}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-xs font-semibold ${
                          cat.resolved ? 'text-plum' : 'text-umber'
                        }`}
                      >
                        {cat.resolved ? 'Settled' : 'Open'}
                      </p>
                      <p className="text-[11px] text-charcoal/65 mt-0.5">
                        {cat.question_ids.length > 0
                          ? `Asked in ${cat.question_ids.join(', ')}`
                          : 'No questions'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-3 pt-3 border-t border-umber/15 text-[11px] text-charcoal/70 leading-relaxed">
                {analysis.completeness.explanation}
              </p>

              <button
                type="button"
                onClick={onGoToCopy}
                className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                <span>Open Brief &amp; Checklist</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      </main>
    );
  }

  const showConfirmed = findingFilter === 'all' || findingFilter === 'confirmed';
  const showUnclear = findingFilter === 'all' || findingFilter === 'unclear';
  const showMissing = findingFilter === 'all' || findingFilter === 'missing';

  return (
    <main
      role="tabpanel"
      id="panel-findings"
      aria-labelledby="tab-findings"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Raw Original Request with Verbatim Evidence Highlights */}
        <section className="lg:col-span-5 space-y-4">
          <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-sm font-semibold text-plum">
                Original client request
              </h1>
              <span className="font-mono text-[11px] text-umber">Source of truth</span>
            </div>
            <p className="mt-1 text-xs text-charcoal/70 leading-relaxed">
              Confirmed items and verifiable Unclear items link to verbatim text below
              with exact offsets. Findings whose quotes could not be verified are
              downgraded to Unclear with an explanation.
            </p>

            <div className="mt-4 p-4 rounded-lg bg-parchment/30 border border-umber/15 text-[15px] leading-[1.85] text-charcoal whitespace-pre-wrap break-words">
              {segments.map((seg, index) => {
                const isSelected =
                  selectedFindingId !== null &&
                  (seg.confirmedIds.includes(selectedFindingId) ||
                    seg.unclearIds.includes(selectedFindingId));
                const hasConfirmed = seg.confirmedIds.length > 0;
                const hasUnclear = seg.unclearIds.length > 0;

                let classes = '';
                if (isSelected) {
                  classes =
                    'bg-muted-rose text-charcoal rounded-sm px-0.5 border-b-2 border-terracotta font-medium';
                } else if (hasUnclear && hasConfirmed) {
                  classes = 'bg-plum/5 border-b-2 border-dotted border-terracotta';
                } else if (hasConfirmed) {
                  classes = 'bg-plum/5 border-b-2 border-plum';
                } else if (hasUnclear) {
                  classes = 'bg-terracotta/5 border-b-2 border-dotted border-terracotta';
                }

                const clickTarget = seg.unclearIds[0] ?? seg.confirmedIds[0] ?? null;

                if (!hasConfirmed && !hasUnclear) {
                  return <span key={index}>{seg.text}</span>;
                }

                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => clickTarget && handleSelectFromText(clickTarget)}
                    className={`inline text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 transition-colors ${classes}`}
                  >
                    {seg.text}
                  </button>
                );
              })}
            </div>

            {analysis.vague_terms.length > 0 && (
              <div className="mt-4 pt-3 border-t border-umber/15">
                <p className="text-[11px] font-medium text-charcoal/75 mb-1.5">
                  Vague wording flagged by deterministic rules:
                </p>
                <div className="flex flex-wrap gap-2">
                  {analysis.vague_terms.map((vt, idx) => (
                    <span
                      key={idx}
                      title={`${vt.reason} — ${vt.clarification_needed}`}
                      className="text-xs italic text-umber border-b border-dotted border-terracotta px-1"
                    >
                      {vt.phrase}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {nestedNote && (
              <div className="mt-3 pt-3 border-t border-umber/15 text-xs text-charcoal/75 leading-relaxed">
                <strong className="text-plum">Nested evidence:</strong> &ldquo;
                {nestedNote.innerQuote}&rdquo; sits inside &ldquo;{nestedNote.outerQuote}
                &rdquo;. The overall action is Confirmed, while unspecified details stay
                Unclear.
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-umber/15 flex flex-wrap items-center gap-4 text-[11px] text-charcoal/75">
              <span className="inline-flex items-center gap-1.5">
                <span className="border-b-2 border-plum font-medium text-plum">
                  Confirmed
                </span>{' '}
                solid line
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="border-b-2 border-dotted border-terracotta font-medium text-umber">
                  Unclear
                </span>{' '}
                dotted line
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="bg-muted-rose px-1 rounded-sm font-medium text-charcoal">
                  Selected
                </span>{' '}
                highlighted
              </span>
            </div>

            {selectedFinding?.evidence && (
              <div className="mt-3 p-3 rounded-md bg-parchment/80 border border-umber/20 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-plum font-medium truncate">
                  Tracing {selectedFinding.id}: &ldquo;{selectedFinding.evidence.quote}&rdquo;
                </span>
                <span className="font-mono text-[11px] text-umber shrink-0">
                  chars {selectedFinding.evidence.start}–{selectedFinding.evidence.end}
                </span>
              </div>
            )}
          </div>

          <div className="bg-cream border border-umber/25 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-plum mb-3">
              <span>Decision categories</span>
              <span className="font-mono text-umber">
                {liveResolvedCount} / {analysis.completeness.total_count} settled
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {liveCategories.map((cat) => (
                <div
                  key={cat.category}
                  className={`px-2.5 py-1.5 rounded border text-xs flex items-center justify-between gap-1 ${
                    cat.resolved
                      ? 'bg-parchment/75 border-plum/25 text-plum'
                      : 'bg-parchment/30 border-umber/20 text-charcoal/80'
                  }`}
                >
                  <span className="truncate font-medium">{cat.label}</span>
                  <span
                    className={`text-[10px] font-semibold shrink-0 ${
                      cat.resolved ? 'text-plum' : 'text-umber'
                    }`}
                  >
                    {cat.resolved ? 'Settled' : 'Open'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Unified Findings Workspace */}
        <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-umber/15 bg-cream flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All findings', count: allFindings.length },
                  { id: 'confirmed', label: 'Confirmed', count: analysis.confirmed.length },
                  { id: 'unclear', label: 'Unclear', count: unclearFindings.length },
                  { id: 'missing', label: 'Missing', count: missingFindings.length },
                ] as { id: FindingFilter; label: string; count: number }[]
              ).map((tab) => {
                const active = findingFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFindingFilter(tab.id)}
                    className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                      active
                        ? 'bg-plum text-cream'
                        : 'bg-parchment/60 text-charcoal/80 hover:bg-parchment hover:text-plum'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className={`font-mono ml-1 ${active ? 'text-cream/80' : 'text-umber'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-6 lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto editorial-scroll">
            {analysis.evidence_stats.downgraded_count > 0 && (
              <div className="p-3 rounded-lg bg-parchment/80 border border-terracotta/35 text-xs text-charcoal flex items-start gap-2">
                <Info className="w-4 h-4 text-terracotta shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Python verification downgraded{' '}
                  <strong>{analysis.evidence_stats.downgraded_count}</strong> AI
                  suggestion(s) from Confirmed to <strong>Unclear</strong> because their
                  quotes were missing, relied on vague wording, or did not support the
                  claim.
                </p>
              </div>
            )}

            {showConfirmed && (
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-plum/20">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="w-4 h-4 text-plum" aria-hidden="true" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-plum">
                      Confirmed{' '}
                      <span className="font-mono text-umber ml-1">
                        {analysis.confirmed.length}
                      </span>
                    </h2>
                  </div>
                  <span className="text-[11px] text-charcoal/65">
                    Quote + claim verified
                  </span>
                </div>

                {analysis.confirmed.length === 0 ? (
                  <p className="py-3 text-xs text-charcoal/70 leading-relaxed">
                    No explicit, unambiguous requirements could be verified with an exact
                    supporting quote. Review <strong>Unclear</strong> and{' '}
                    <strong>Missing</strong> items or switch to{' '}
                    <strong>Questions</strong> to confirm scope with the client.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {analysis.confirmed.map((item) => {
                      const isSelected = selectedFindingId === item.id;
                      return (
                        <button
                          key={item.id}
                          id={`finding-${item.id}`}
                          type="button"
                          onClick={() => setSelectedFindingId(item.id)}
                          className={`w-full text-left p-3.5 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
                            isSelected
                              ? 'bg-muted-rose/35 border-terracotta/40'
                              : 'bg-parchment/20 border-umber/15 hover:bg-parchment/60'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-plum">
                              {item.id}
                            </span>
                            <span className="text-sm font-semibold text-charcoal break-words">
                              {item.title}
                            </span>
                            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                              Confirmed
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-parchment border border-umber/20 text-umber">
                              {item.category_label}
                            </span>
                            <PriorityBadge priority={item.priority} />
                          </div>
                          <p className="mt-1.5 text-xs text-charcoal/80 leading-relaxed break-words">
                            {item.description}
                          </p>
                          {item.evidence && (
                            <p className="mt-1.5 text-xs italic text-plum break-words">
                              Quote: &ldquo;{item.evidence.quote}&rdquo;
                            </p>
                          )}
                          {item.evidence?.verified && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-plum">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                Quote verified &middot;{' '}
                                {item.evidence.claim_supported !== false
                                  ? 'Claim supported'
                                  : 'Needs review'}
                              </span>
                              <span className="font-mono px-1.5 py-0.5 rounded bg-muted-rose/70 text-charcoal">
                                chars {item.evidence.start}–{item.evidence.end}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showUnclear && (
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-terracotta/25">
                  <div className="flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-terracotta" aria-hidden="true" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-umber">
                      Unclear{' '}
                      <span className="font-mono text-umber ml-1">
                        {unclearFindings.length}
                      </span>
                    </h2>
                  </div>
                  <span className="text-[11px] text-charcoal/65">
                    Needs client clarification
                  </span>
                </div>

                {unclearFindings.length === 0 ? (
                  <p className="py-3 text-xs text-charcoal/65">
                    No ambiguous or unverified wording flagged.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {unclearFindings.map((item) => {
                      const isSelected = selectedFindingId === item.id;
                      return (
                        <div
                          key={item.id}
                          id={`finding-${item.id}`}
                          className={`rounded-lg border transition-colors ${
                            isSelected
                              ? 'bg-muted-rose/35 border-terracotta/40'
                              : 'bg-parchment/20 border-umber/15 hover:bg-parchment/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedFindingId(item.id)}
                            className="w-full text-left p-3.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-umber">
                                {item.id}
                              </span>
                              <span className="text-sm font-semibold text-charcoal break-words">
                                {item.title}
                              </span>
                              <span
                                className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                  item.resolved_by_user
                                    ? 'bg-plum text-cream border-plum'
                                    : 'bg-parchment text-umber border-terracotta/40'
                                }`}
                              >
                                {item.resolved_by_user
                                  ? 'Confirmed via clarification'
                                  : 'Unclear'}
                              </span>
                              <span className="text-[11px] px-2 py-0.5 rounded bg-parchment border border-umber/20 text-umber">
                                {item.category_label}
                              </span>
                              <PriorityBadge priority={item.priority} />
                              {item.downgraded && (
                                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-muted-rose/60 text-umber">
                                  <AlertTriangle className="w-3 h-3 text-terracotta shrink-0" aria-hidden="true" />
                                  {item.evidence?.verified
                                    ? 'Quote found, claim unverified — downgraded'
                                    : 'Quote unverified — downgraded'}
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 text-xs text-charcoal/80 leading-relaxed break-words">
                              {item.description}
                            </p>
                            {item.evidence && (
                              <p className="mt-1.5 text-xs text-umber break-words">
                                <span className="italic text-charcoal">
                                  &ldquo;{item.evidence.quote}&rdquo;
                                </span>
                                {item.reason && (
                                  <span className="ml-2 text-umber">— {item.reason}</span>
                                )}
                              </p>
                            )}
                            {!item.evidence && item.reason && (
                              <p className="mt-1.5 text-xs text-umber font-medium break-words">
                                {item.reason}
                              </p>
                            )}
                            {item.resolved_by_user && item.user_answer && (
                              <p className="mt-1.5 text-xs text-plum font-medium break-words">
                                Confirmed answer: &ldquo;{item.user_answer}&rdquo;
                              </p>
                            )}
                            {!item.resolved_by_user && item.user_answer && (
                              <p className="mt-1.5 text-xs text-umber break-words">
                                Unresolved note saved: &ldquo;{item.user_answer}&rdquo; (still open)
                              </p>
                            )}
                          </button>

                          {item.related_question_id && !item.resolved_by_user && (
                            <div className="px-3.5 pb-3 pt-1 border-t border-umber/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-plum break-words">
                                Asked in <strong>{item.related_question_id}</strong>:{' '}
                                {item.related_question_text}
                              </span>
                              <button
                                type="button"
                                onClick={onGoToQuestions}
                                className="inline-flex items-center gap-1 font-semibold text-plum hover:text-terracotta shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                              >
                                <span>Answer {item.related_question_id}</span>
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showMissing && (
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-umber/25">
                  <div className="flex items-center gap-2">
                    <SquareDashedBottom className="w-4 h-4 text-umber" aria-hidden="true" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                      Missing{' '}
                      <span className="font-mono text-umber ml-1">
                        {missingFindings.length}
                      </span>
                    </h2>
                  </div>
                  <span className="text-[11px] text-charcoal/65">
                    Not mentioned by client
                  </span>
                </div>

                {missingFindings.length === 0 ? (
                  <p className="py-3 text-xs text-charcoal/65">
                    All decision checklist slots were addressed.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {missingFindings.map((item) => (
                      <div
                        key={item.id}
                        id={`finding-${item.id}`}
                        className="p-3.5 rounded-lg border border-dashed border-umber/35 bg-parchment/45"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-umber">{item.id}</span>
                            <span className="text-sm font-medium text-charcoal break-words">
                              {item.title}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                item.resolved_by_user
                                  ? 'bg-plum text-cream border-plum'
                                  : 'bg-cream text-umber border-umber/30'
                              }`}
                            >
                              {item.resolved_by_user
                                ? 'Confirmed via clarification'
                                : 'Missing'}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-cream border border-umber/20 text-umber">
                              {item.category_label}
                            </span>
                            <PriorityBadge priority={item.priority} />
                          </div>
                          <span className="text-[11px] text-umber">
                            {item.resolved_by_user
                              ? 'Confirmed in Questions'
                              : 'Nothing to quote'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-charcoal/75 leading-relaxed break-words">
                          {item.description}
                        </p>
                        {item.resolved_by_user && item.user_answer && (
                          <p className="mt-1.5 text-xs text-plum font-medium break-words">
                            Confirmed answer: &ldquo;{item.user_answer}&rdquo;
                          </p>
                        )}
                        {!item.resolved_by_user && item.user_answer && (
                          <p className="mt-1.5 text-xs text-umber break-words">
                            Unresolved note saved: &ldquo;{item.user_answer}&rdquo; (still open)
                          </p>
                        )}
                        {item.related_question_id && !item.resolved_by_user && (
                          <div className="mt-2 pt-2 border-t border-umber/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="text-plum break-words">
                              Asked in <strong>{item.related_question_id}</strong>:{' '}
                              {item.related_question_text}
                            </span>
                            <button
                              type="button"
                              onClick={onGoToQuestions}
                              className="inline-flex items-center gap-1 font-semibold text-plum hover:text-terracotta shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                            >
                              <span>Answer {item.related_question_id}</span>
                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-4 sm:px-5 py-3.5 border-t border-umber/15 bg-parchment/45 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-charcoal/75">
              {openQuestionsCount > 0
                ? `${openQuestionsCount} clarification question(s) open`
                : 'All clarification questions confirmed'}
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onGoToQuestions}
                className="px-3.5 py-2 min-h-[40px] rounded-md border border-plum/30 bg-cream hover:bg-parchment text-plum text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                Answer questions ({openQuestionsCount} open)
              </button>
              <button
                type="button"
                onClick={onGoToCopy}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
              >
                <span>Open Brief &amp; Checklist</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}