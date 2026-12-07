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
  MessageSquarePlus,
  Pencil,
  Plus,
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
  classifyClarificationAnswer,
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
  liveCategories: CategoryCompleteness[];
  liveResolvedCount: number;
  onChangeAnswerDraft: (questionId: string, value: string) => void;
  onUpdateQuestions: (next: ClarificationQuestion[]) => void;
  onSubmitQuestionAnswer: (
    questionId: string,
    answerText: string,
    intent: 'note' | 'confirm'
  ) => void;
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
    high: 'bg-terracotta/15 text-terracotta border-terracotta/35',
    medium: 'bg-muted-rose/45 text-umber border-umber/25',
    low: 'bg-parchment text-charcoal/75 border-umber/20',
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
      style: 'bg-parchment text-terracotta border-terracotta/35',
    },
    answer_received_unresolved: {
      label: 'Unresolved note',
      style: 'bg-muted-rose/40 text-umber border-umber/35',
    },
    needs_clarification: {
      label: 'Needs clarification',
      style: 'bg-muted-rose/55 text-terracotta border-terracotta/45',
    },
    decision_confirmed: {
      label: 'Confirmed',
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
    const nextNum = questions.length + 1;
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
    };
    onUpdateQuestions([...questions, newItem]);
    setNewQuestionText('');
    setNewQuestionReason('');
    setNewQuestionPriority('medium');
    setShowAddForm(false);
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
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-cream border border-umber/25 rounded-xl flex flex-col overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-umber/15 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-lg font-semibold text-plum">
                    Clarification questions for the client
                  </h1>
                  <p className="mt-1 text-xs text-charcoal/75 leading-relaxed">
                    Submitting an undecided reply (e.g. &ldquo;haven&apos;t decided
                    yet&rdquo;) saves a note without marking the decision Confirmed.
                    Only settled decisions update the brief.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-plum/25 bg-parchment/60 hover:bg-parchment text-plum text-xs font-medium transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add question</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyAllQuestions}
                    disabled={questions.length === 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-terracotta hover:bg-umber disabled:opacity-50 text-cream text-xs font-semibold transition-colors"
                  >
                    {copiedKey === 'all-questions' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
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
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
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

              {copyFeedback && (
                <p className="text-xs text-plum bg-parchment/80 border border-plum/20 rounded px-3 py-1.5">
                  {copyFeedback}
                </p>
              )}

              {showAddForm && (
                <div className="p-4 rounded-lg border border-plum/25 bg-parchment/50 space-y-3">
                  <p className="text-xs font-semibold text-plum">Add custom question</p>
                  <input
                    type="text"
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Write a clear, specific question for the client..."
                    className="w-full px-3 py-2 text-sm rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={newQuestionReason}
                      onChange={(e) => setNewQuestionReason(e.target.value)}
                      placeholder="Why this matters (optional)"
                      className="sm:col-span-2 px-3 py-2 text-xs rounded border border-umber/30 bg-cream focus:outline-none focus:border-plum"
                    />
                    <select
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
                      className="px-3 py-1.5 rounded bg-plum text-cream text-xs font-medium"
                    >
                      Save question
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-1.5 text-xs text-umber"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-6 lg:max-h-[calc(100vh-21rem)] lg:overflow-y-auto editorial-scroll">
              {filteredQuestions.length === 0 ? (
                <p className="text-sm text-charcoal/70 py-8 text-center border border-dashed border-umber/25 rounded-lg">
                  {questionFilter === 'open'
                    ? 'All clarification questions have confirmed decisions.'
                    : questionFilter === 'resolved'
                      ? 'No questions have been confirmed yet.'
                      : 'No questions right now. You can add one above or continue to the brief.'}
                </p>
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
                            group.priority === 'high' ? 'text-terracotta' : 'text-plum'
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
                          const currentDraft = answerDrafts[q.id] ?? q.answer ?? '';
                          const evaluation = classifyClarificationAnswer(q, currentDraft);
                          const hasDraftText = currentDraft.trim().length > 0;

                          return (
                            <div
                              key={q.id}
                              className={`py-4 space-y-2.5 ${
                                group.priority === 'high' && !isConfirmed
                                  ? 'pl-3 border-l-2 border-terracotta/60 -ml-3'
                                  : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5 flex-1">
                                  <span className="font-mono text-xs text-umber pt-0.5 shrink-0">
                                    {q.id}
                                  </span>
                                  <div className="flex-1 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <QuestionStatusBadge status={qStatus} />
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
                                          value={editingText}
                                          onChange={(e) => setEditingText(e.target.value)}
                                          className="w-full p-2 text-sm rounded border border-plum bg-parchment/40 focus:outline-none"
                                        />
                                        <div className="flex gap-2">
                                          <button
                                            type="button"
                                            onClick={() => handleSaveEditQuestion(q.id)}
                                            className="px-2.5 py-1 rounded bg-plum text-cream text-xs"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingQuestionId(null)}
                                            className="px-2.5 py-1 text-xs text-umber"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-sm font-medium text-charcoal leading-relaxed">
                                        {q.question}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    title="Copy question"
                                    onClick={() => handleCopyText(q.id, q.question)}
                                    className="p-1.5 rounded hover:bg-parchment text-umber hover:text-plum"
                                  >
                                    {copiedKey === q.id ? (
                                      <Check className="w-3.5 h-3.5 text-plum" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    title="Edit question text"
                                    onClick={() => {
                                      setEditingQuestionId(q.id);
                                      setEditingText(q.question);
                                    }}
                                    className="p-1.5 rounded hover:bg-parchment text-umber hover:text-plum"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete question"
                                    onClick={() => handleDeleteQuestion(q.id)}
                                    className="p-1.5 rounded hover:bg-muted-rose/50 text-umber hover:text-terracotta"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <p className="pl-7 text-xs text-charcoal/70">{q.reason}</p>

                              <div className="pl-7 space-y-2">
                                {isConfirmed && !isEditingAnswer ? (
                                  <div className="p-3 rounded-md bg-parchment/75 border border-plum/25 flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs">
                                      <span className="font-semibold text-plum">
                                        Confirmed decision:{' '}
                                      </span>
                                      <span className="font-serif text-sm text-charcoal">
                                        {q.answer}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onChangeAnswerDraft(q.id, q.answer);
                                          setEditingAnswerId(q.id);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-plum/25 bg-cream hover:bg-parchment text-xs text-plum font-medium"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Edit answer</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onReopenQuestion(q.id)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-umber/30 bg-cream hover:bg-parchment text-xs text-umber font-medium"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Reopen</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                      <input
                                        type="text"
                                        value={currentDraft}
                                        onChange={(e) =>
                                          onChangeAnswerDraft(q.id, e.target.value)
                                        }
                                        placeholder="Enter client's response..."
                                        className="flex-1 px-3 py-1.5 text-xs rounded border border-umber/30 bg-parchment/30 focus:bg-cream focus:outline-none focus:border-plum"
                                      />
                                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          disabled={!hasDraftText}
                                          onClick={() => {
                                            onSubmitQuestionAnswer(
                                              q.id,
                                              currentDraft,
                                              'note'
                                            );
                                            setEditingAnswerId(null);
                                          }}
                                          title="Save response as an unresolved note without changing the brief"
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-umber/35 bg-cream hover:bg-parchment disabled:opacity-40 disabled:cursor-not-allowed text-umber text-xs font-medium"
                                        >
                                          <Bookmark className="w-3 h-3" />
                                          <span>Save note</span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={!evaluation.canConfirm}
                                          onClick={() => {
                                            onSubmitQuestionAnswer(
                                              q.id,
                                              currentDraft,
                                              'confirm'
                                            );
                                            setEditingAnswerId(null);
                                          }}
                                          title={
                                            evaluation.canConfirm
                                              ? 'Confirm this settled decision and update the project brief'
                                              : evaluation.reason ||
                                                'Enter a concrete decision to confirm'
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed text-cream text-xs font-medium"
                                        >
                                          <MessageSquarePlus className="w-3.5 h-3.5" />
                                          <span>Confirm decision</span>
                                        </button>

                                        {isEditingAnswer && (
                                          <button
                                            type="button"
                                            onClick={() => setEditingAnswerId(null)}
                                            className="px-2 py-1.5 text-xs text-umber"
                                          >
                                            Cancel
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {hasDraftText && !evaluation.canConfirm && evaluation.reason && (
                                      <p className="text-[11px] text-terracotta flex items-start gap-1.5 leading-relaxed">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                        <span>{evaluation.reason}</span>
                                      </p>
                                    )}

                                    {!hasDraftText && q.answer && q.clarification_note && (
                                      <p className="text-[11px] text-umber">
                                        Saved note: &ldquo;{q.answer}&rdquo; — {q.clarification_note}
                                      </p>
                                    )}
                                  </>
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
            <div className="bg-cream border border-umber/25 rounded-xl p-6">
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
                          cat.resolved ? 'text-plum' : 'text-terracotta'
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
                className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-semibold transition-colors"
              >
                <span>Continue to Final Brief &amp; Checklist</span>
                <ArrowRight className="w-3.5 h-3.5" />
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
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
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
              Every Confirmed and Unclear finding is verified verbatim against this
              unmodified text. Unmentioned topics appear under Missing.
            </p>

            <div className="mt-4 p-4 rounded-lg bg-parchment/30 border border-umber/15 font-serif text-[17px] leading-[1.85] text-charcoal whitespace-pre-wrap">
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
                    'bg-muted-rose text-charcoal rounded-sm px-0.5 border-b-2 border-terracotta';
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
                    className={`inline text-left cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-plum/50 transition-colors ${classes}`}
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
                      className="font-serif italic text-sm text-umber border-b border-dotted border-terracotta px-1"
                    >
                      {vt.phrase}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {nestedNote && (
              <div className="mt-3 pt-3 border-t border-umber/15 text-xs text-charcoal/75 leading-relaxed">
                <strong className="text-plum">Nested evidence.</strong> &ldquo;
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
              <div className="mt-3 p-3 rounded-md bg-parchment/80 border border-umber/20 text-xs flex items-center justify-between gap-2">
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
            <div className="grid grid-cols-2 gap-2">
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
                      cat.resolved ? 'text-plum' : 'text-terracotta'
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
          <div className="px-5 py-3.5 border-b border-umber/15 bg-cream flex flex-wrap items-center justify-between gap-3">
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
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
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

          <div className="p-5 space-y-6 lg:max-h-[calc(100vh-19rem)] lg:overflow-y-auto editorial-scroll">
            {showConfirmed && (
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-plum/20">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="w-4 h-4 text-plum" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-plum">
                      Confirmed{' '}
                      <span className="font-mono text-umber ml-1">
                        {analysis.confirmed.length}
                      </span>
                    </h2>
                  </div>
                  <span className="text-[11px] text-charcoal/65">
                    Verified in client text
                  </span>
                </div>

                {analysis.confirmed.length === 0 ? (
                  <p className="py-3 text-xs text-charcoal/65">
                    No explicit, unambiguous requirements could be verified with an exact
                    quote.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {analysis.confirmed.map((item) => {
                      const isSelected = selectedFindingId === item.id;
                      return (
                        <button
                          key={item.id}
                          id={`finding-${item.id}`}
                          type="button"
                          onClick={() => setSelectedFindingId(item.id)}
                          className={`w-full text-left p-3.5 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
                            isSelected
                              ? 'bg-muted-rose/35 border-terracotta/40'
                              : 'bg-transparent border-transparent hover:bg-parchment/60 hover:border-umber/15'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-plum">
                              {item.id}
                            </span>
                            <span className="text-sm font-semibold text-charcoal">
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
                          <p className="mt-1 text-xs text-charcoal/80">{item.description}</p>
                          {item.evidence && (
                            <p className="mt-1 font-serif italic text-sm text-plum">
                              &ldquo;{item.evidence.quote}&rdquo;
                            </p>
                          )}
                          {isSelected && item.evidence?.verified && (
                            <div className="mt-1.5 flex items-center gap-2 text-xs text-plum">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Highlighted on left &middot; Exact match</span>
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-muted-rose text-charcoal">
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
                    <HelpCircle className="w-4 h-4 text-terracotta" />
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
                    No ambiguous wording flagged.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {unclearFindings.map((item) => {
                      const isSelected = selectedFindingId === item.id;
                      return (
                        <button
                          key={item.id}
                          id={`finding-${item.id}`}
                          type="button"
                          onClick={() => setSelectedFindingId(item.id)}
                          className={`w-full text-left p-3.5 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${
                            isSelected
                              ? 'bg-muted-rose/35 border-terracotta/40'
                              : 'bg-transparent border-transparent hover:bg-parchment/60 hover:border-umber/15'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-terracotta">
                              {item.id}
                            </span>
                            <span className="text-sm font-semibold text-charcoal">
                              {item.title}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                item.resolved_by_user
                                  ? 'bg-plum text-cream border-plum'
                                  : 'bg-parchment text-terracotta border-terracotta/35'
                              }`}
                            >
                              {item.resolved_by_user ? 'Confirmed by you' : 'Unclear'}
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-parchment border border-umber/20 text-umber">
                              {item.category_label}
                            </span>
                            <PriorityBadge priority={item.priority} />
                            {item.downgraded && (
                              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-muted-rose/60 text-umber">
                                <AlertTriangle className="w-3 h-3 text-terracotta" />
                                Downgraded
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-charcoal/80">{item.description}</p>
                          {item.evidence && (
                            <p className="mt-1 text-xs text-umber">
                              <span className="font-serif italic text-sm text-charcoal">
                                &ldquo;{item.evidence.quote}&rdquo;
                              </span>
                              {item.reason && (
                                <span className="ml-2 text-terracotta">— {item.reason}</span>
                              )}
                            </p>
                          )}
                          {!item.evidence && item.reason && (
                            <p className="mt-1 text-xs text-terracotta">{item.reason}</p>
                          )}
                          {item.resolved_by_user && item.user_answer && (
                            <p className="mt-1.5 text-xs text-plum font-medium">
                              Confirmed answer: &ldquo;{item.user_answer}&rdquo;
                            </p>
                          )}
                          {!item.resolved_by_user && item.user_answer && (
                            <p className="mt-1.5 text-xs text-umber">
                              Unresolved note saved: &ldquo;{item.user_answer}&rdquo; (still open)
                            </p>
                          )}
                          {item.related_question_id && !item.resolved_by_user && (
                            <p className="mt-1.5 text-[11px] text-plum">
                              Asked in <strong>{item.related_question_id}</strong>:{' '}
                              {item.related_question_text}
                            </p>
                          )}
                        </button>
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
                    <SquareDashedBottom className="w-4 h-4 text-umber" />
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
                    All decision checklist categories were addressed.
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
                            <span className="text-sm font-medium text-charcoal">
                              {item.title}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                item.resolved_by_user
                                  ? 'bg-plum text-cream border-plum'
                                  : 'bg-cream text-umber border-umber/30'
                              }`}
                            >
                              {item.resolved_by_user ? 'Confirmed by you' : 'Missing'}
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
                        <p className="mt-1 text-xs text-charcoal/75">{item.description}</p>
                        {item.resolved_by_user && item.user_answer && (
                          <p className="mt-1.5 text-xs text-plum font-medium">
                            Confirmed answer: &ldquo;{item.user_answer}&rdquo;
                          </p>
                        )}
                        {!item.resolved_by_user && item.user_answer && (
                          <p className="mt-1.5 text-xs text-umber">
                            Unresolved note saved: &ldquo;{item.user_answer}&rdquo; (still open)
                          </p>
                        )}
                        {item.related_question_id && !item.resolved_by_user && (
                          <p className="mt-1.5 text-[11px] text-plum">
                            Asked in <strong>{item.related_question_id}</strong>:{' '}
                            {item.related_question_text}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-umber/15 bg-parchment/45 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-charcoal/75">
              {openQuestionsCount > 0
                ? `${openQuestionsCount} clarification question(s) open`
                : 'All clarification questions confirmed'}
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onGoToQuestions}
                className="px-3.5 py-2 rounded-md border border-plum/30 bg-cream hover:bg-parchment text-plum text-xs font-medium transition-colors"
              >
                Answer questions ({openQuestionsCount} open)
              </button>
              <button
                type="button"
                onClick={onGoToCopy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-terracotta hover:bg-umber text-cream text-xs font-semibold transition-colors"
              >
                <span>Continue to Final Brief</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}