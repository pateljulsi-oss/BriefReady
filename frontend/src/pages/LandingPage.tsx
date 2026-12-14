import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Download,
  FileSearch,
  GitBranch,
  HelpCircle,
  History,
  ListChecks,
  MessageSquareMore,
  ShieldCheck,
} from 'lucide-react';
import BriefReadyBrand from '../components/BriefReadyMark';

interface LandingPageProps {
  hasActiveAnalysis: boolean;
  savedDraftAt: string | null;
  onOpenWorkspace: () => void;
  onResumeDraft: () => void;
}

const LIFECYCLE_PILLS = [
  'Analyze',
  'Clarify',
  'Create Brief',
  'Detect Changes',
  'Assess Impact',
  'Track Approval',
];

const PROBLEM_POINTS = [
  {
    title: 'Vague client requirements',
    description:
      'Requests arrive as short chat messages like "build a modern portal ASAP" without defining layout, features, or concrete timelines.',
  },
  {
    title: 'Missing project decisions',
    description:
      'Essential details—page counts, user roles, copy ownership, hosting, and acceptance criteria—are left unmentioned until development stalls.',
  },
  {
    title: 'Unmanaged scope creep & rework',
    description:
      'Follow-up messages add features, shift deadlines, or contradict earlier agreements without clear cost, timeline, or approval tracking.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Evidence-Based Analysis',
    points: [
      'Extract requirements from the client’s original request.',
      'Separate confirmed facts, unclear details, and missing decisions.',
      'Show evidence-backed findings with exact source quotes.',
    ],
  },
  {
    step: '02',
    title: 'Intelligent Clarification',
    points: [
      'Identify unanswered questions prioritized by project risk.',
      'Evaluate client answers for vagueness, gaps, or conflicts.',
      'Confirm decisions only when supported by sufficient information.',
    ],
  },
  {
    step: '03',
    title: 'Professional Project Brief',
    points: [
      'Generate an editable brief keeping open items "To be confirmed".',
      'Create a synced deliverables checklist.',
      'Export a server-revalidated PDF, Markdown, or plain-text brief.',
    ],
  },
  {
    step: '04',
    title: 'Scope Change Detection',
    points: [
      'Compare new client messages against confirmed project scope.',
      'Identify added, changed, conflicting, and explicitly removed items.',
      'Show verbatim evidence so you can Accept, Reject, or Keep to clarify.',
    ],
  },
  {
    step: '05',
    title: 'Scope Impact Analysis',
    points: [
      'Assess additional effort in hours or working days.',
      'Calculate revised budget when required values and currency exist.',
      'Label user-entered, calculated, and unavailable ("Not provided") data.',
    ],
  },
  {
    step: '06',
    title: 'Client Approval Tracking',
    points: [
      'Generate structured Change Request documents and PDFs.',
      'Track Draft, Awaiting Approval, Approved, Rejected, and Revision Requested.',
      'Maintain append-only version and manual approval history.',
    ],
  },
];

const IMPLEMENTED_FEATURES = [
  {
    icon: FileSearch,
    title: 'Evidence-backed extraction',
    description:
      'Confirmed items trace directly to exact source quotes and character offsets; unverified findings are downgraded to Unclear.',
  },
  {
    icon: CheckSquare,
    title: 'Three-way classification',
    description:
      'Separates Confirmed facts from subjective Unclear wording, downgraded claims, and unaddressed Missing decisions.',
  },
  {
    icon: ShieldCheck,
    title: 'Quote, claim & negation checks',
    description:
      'Deterministic Python rules verify quotes, title/description support, explicit exclusions, and contradictory statements.',
  },
  {
    icon: ListChecks,
    title: 'Slot-based missing detection',
    description:
      'Checks independent slots across 9 categories including pages, content, constraints, and booking workflows.',
  },
  {
    icon: MessageSquareMore,
    title: 'Clarification intelligence',
    description:
      'Tracks 4 clarification states, flags incomplete or conflicting replies, suggests follow-ups, and logs answer history.',
  },
  {
    icon: ClipboardCheck,
    title: 'Confirmed-only brief & checklist',
    description:
      'Renders an editable brief marked "To be confirmed" for unsettled items and synchronizes a checkable deliverables list.',
  },
  {
    icon: GitBranch,
    title: 'Change Request & PDF export',
    description:
      'Exports server-validated Project Brief and Change Request PDFs with exact source offsets and transparent estimate provenance.',
  },
  {
    icon: Download,
    title: 'Version & approval history',
    description:
      'Preserves restorable brief versions alongside append-only Change Request revisions and manual approval logs in your browser.',
  },
];

export default function LandingPage({
  hasActiveAnalysis,
  savedDraftAt,
  onOpenWorkspace,
  onResumeDraft,
}: LandingPageProps) {
  return (
    <div id="top" className="flex-1 flex flex-col">
      <main className="flex-1">
        {/* SECTION 1 — HERO */}
        <section className="border-b border-umber/15 bg-gradient-to-b from-cream/70 to-parchment">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6 min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-umber/25 bg-cream text-xs font-medium text-umber">
                <span className="w-1.5 h-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                <span>From first client request to final scope-change approval</span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl font-semibold tracking-[-0.025em] text-plum leading-[1.1]">
                Build with clarity. Not assumptions.
              </h1>

              <p className="text-base sm:text-[17px] text-charcoal/80 leading-relaxed max-w-xl">
                BriefReady helps freelancers turn informal client requests into
                evidence-backed project briefs, manage changing requirements, assess
                their impact, and document client approval—while keeping unsettled
                details transparently marked{' '}
                <strong className="font-semibold text-plum">To be confirmed</strong>.
              </p>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-umber">
                {LIFECYCLE_PILLS.map((stage, idx) => (
                  <span key={stage} className="inline-flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-cream border border-umber/20 text-plum">
                      {stage}
                    </span>
                    {idx < LIFECYCLE_PILLS.length - 1 && (
                      <span className="text-terracotta" aria-hidden="true">
                        &rarr;
                      </span>
                    )}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenWorkspace}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-md bg-terracotta hover:bg-umber text-cream text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  <span>
                    {hasActiveAnalysis ? 'Return to Workspace' : 'Open Workspace'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] rounded-md border border-plum/25 bg-cream hover:bg-parchment text-plum text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  Explore how it works
                </a>
              </div>

              {savedDraftAt && (
                <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-umber">
                  <History className="w-3.5 h-3.5 text-plum shrink-0" aria-hidden="true" />
                  <span>
                    Saved browser draft from {new Date(savedDraftAt).toLocaleDateString()}.
                  </span>
                  <button
                    type="button"
                    onClick={onResumeDraft}
                    className="font-semibold text-plum underline underline-offset-4 hover:text-terracotta focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 rounded"
                  >
                    Resume in Workspace
                  </button>
                </div>
              )}
            </div>

            {/* Hero Product Preview Card */}
            <div className="lg:col-span-6 min-w-0">
              <div className="bg-cream border border-umber/25 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-parchment/70 border-b border-umber/15 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-terracotta/70" aria-hidden="true" />
                    <span className="w-2.5 h-2.5 rounded-full bg-plum/40" aria-hidden="true" />
                    <span className="text-xs font-semibold text-plum ml-1">
                      Workspace preview
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-umber">
                    Illustrative example
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  <div className="p-3.5 rounded-lg bg-parchment/45 border border-umber/15 text-sm leading-relaxed text-charcoal">
                    &ldquo;Need a{' '}
                    <span className="border-b-2 border-dotted border-terracotta bg-terracotta/5 px-0.5 font-medium">
                      modern
                    </span>{' '}
                    <span className="border-b-2 border-plum bg-plum/5 px-0.5 font-medium">
                      client portal to book consultations
                    </span>{' '}
                    <span className="border-b-2 border-dotted border-terracotta bg-terracotta/5 px-0.5 font-medium">
                      ASAP
                    </span>
                    .&rdquo;
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3 rounded-lg border border-plum/25 bg-parchment/30">
                      <span className="inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                        Confirmed
                      </span>
                      <p className="mt-2 font-semibold text-charcoal">
                        Consultation booking
                      </p>
                      <p className="mt-1 text-plum italic">
                        &ldquo;book consultations&rdquo;
                      </p>
                    </div>

                    <div className="p-3 rounded-lg border border-terracotta/30 bg-muted-rose/20">
                      <span className="inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-cream border border-terracotta/40 text-umber">
                        Unclear
                      </span>
                      <p className="mt-2 font-semibold text-charcoal">
                        Visual style &amp; timeline
                      </p>
                      <p className="mt-1 text-umber">
                        &ldquo;modern&rdquo;, &ldquo;ASAP&rdquo; lack specifics
                      </p>
                    </div>

                    <div className="p-3 rounded-lg border border-dashed border-umber/40 bg-parchment/40">
                      <span className="inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-cream border border-umber/30 text-umber">
                        Missing
                      </span>
                      <p className="mt-2 font-semibold text-charcoal">
                        Payment &amp; acceptance
                      </p>
                      <p className="mt-1 text-umber">Marked To be confirmed</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-umber/15 flex flex-wrap items-center justify-between gap-2 text-xs text-umber">
                    <span>Tracks initial brief through scope-change approval</span>
                    <span className="font-mono text-[11px] text-plum font-medium">
                      Confirmed quotes verified verbatim
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2 — THE PROBLEM */}
        <section id="problem" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
              The Problem
            </p>
            <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
              Guessing missing scope—and unrecorded follow-up changes—creates silent risk.
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-charcoal/75 leading-relaxed">
              Misunderstandings start during intake when incomplete requests are treated
              as settled, and grow mid-project when client changes aren’t traced against
              time, cost, and approval.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
            {PROBLEM_POINTS.map((item) => (
              <article
                key={item.title}
                className="bg-cream border border-umber/20 rounded-xl p-6 space-y-2.5"
              >
                <AlertCircle className="w-5 h-5 text-terracotta" aria-hidden="true" />
                <h3 className="text-base font-semibold text-plum">{item.title}</h3>
                <p className="text-sm text-charcoal/75 leading-relaxed">
                  {item.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* SECTION 3 — HOW IT WORKS (6 STAGES) */}
        <section id="how-it-works" className="border-y border-umber/15 bg-cream/65">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                How It Works
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                Six structured stages across the full project scope lifecycle.
              </h2>
              <p className="mt-2 text-sm text-charcoal/75 leading-relaxed">
                Analyze &rarr; Clarify &rarr; Create Brief &rarr; Detect Changes &rarr;
                Assess Impact &rarr; Track Approval.
              </p>
            </div>

            <ol className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {WORKFLOW_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="bg-cream border border-umber/20 rounded-xl p-5 sm:p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-block font-mono text-xs font-semibold px-2 py-0.5 rounded bg-parchment border border-umber/25 text-terracotta">
                        Stage {item.step}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-semibold text-plum leading-snug">
                      {item.title}
                    </h3>
                    <ul className="mt-2.5 space-y-1.5 text-xs text-charcoal/80 leading-relaxed">
                      {item.points.map((point) => (
                        <li key={point} className="flex items-start gap-2">
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-terracotta/80 shrink-0 mt-1.5"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* SECTION 4 — FEATURES & TWO PRODUCT PREVIEWS */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
              Capabilities
            </p>
            <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
              Built for scope verification, change control, and impact clarity.
            </h2>
          </div>

          {/* Highlighted New Capabilities: Scope Change Detection + Scope Impact & Approval */}
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Feature A: Scope Change Detection + Preview A */}
            <article className="bg-cream border border-umber/25 rounded-xl p-6 flex flex-col justify-between space-y-5 min-w-0">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                    <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Scope Change Detection</span>
                  </span>
                </div>
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-plum">
                  Know What Changed. Know Why.
                </h3>
                <p className="text-sm text-charcoal/80 leading-relaxed">
                  Compare new client messages against confirmed project scope. Identify
                  added requirements, changed decisions and conflicts with
                  evidence-backed explanations.
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-charcoal/85">
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Evidence-backed comparisons</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Added, changed &amp; conflicting items</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Explicit removal detection</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Human Accept, Reject &amp; Clarify choices</span>
                  </li>
                </ul>
              </div>

              {/* Preview A — Scope Change Detection (Illustrative example) */}
              <div className="rounded-xl border border-umber/25 bg-parchment/45 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-parchment/80 border-b border-umber/15 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-plum">
                    Scope Changes Preview
                  </span>
                  <span className="font-mono text-umber">Illustrative example</span>
                </div>

                <div className="p-3.5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-umber">
                      Baseline:
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cream border border-plum/20 text-plum font-mono text-[10px]">
                      C1 · Homepage
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cream border border-plum/20 text-plum font-mono text-[10px]">
                      C2 · Launch May 10, 2027
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-cream border border-umber/20 text-charcoal/85">
                    <span className="font-semibold text-plum">New client message: </span>
                    &ldquo;Please add an admin dashboard and move launch to August 15,
                    2027.&rdquo;
                  </div>

                  <div className="space-y-2">
                    <div className="p-3 rounded-lg bg-cream border border-plum/30 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-plum">SC1</span>
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                            Added requirement
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border border-umber/30 bg-parchment text-umber">
                          Pending human review
                        </span>
                      </div>
                      <p className="font-semibold text-charcoal">Admin dashboard</p>
                      <p className="italic text-plum/85">
                        Quote: &ldquo;add an admin dashboard&rdquo; (chars 7–29)
                      </p>
                      <div className="pt-1 flex flex-wrap gap-1.5 text-[10px] font-medium">
                        <span className="px-2 py-0.5 rounded bg-plum/10 border border-plum/25 text-plum">
                          Accept change
                        </span>
                        <span className="px-2 py-0.5 rounded bg-parchment border border-umber/25 text-umber">
                          Keep for clarification
                        </span>
                        <span className="px-2 py-0.5 rounded bg-parchment border border-umber/25 text-charcoal/70">
                          Reject change
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-cream border border-terracotta/40 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-plum">SC2</span>
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-terracotta/15 border border-terracotta/45 text-umber">
                            Changed requirement
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-umber">
                          Related: C2
                        </span>
                      </div>
                      <p className="font-semibold text-charcoal">
                        Move launch to August 15, 2027
                      </p>
                      <p className="italic text-plum/85">
                        Quote: &ldquo;move launch to August 15, 2027&rdquo; (chars 34–64)
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            {/* Feature B: Scope Impact Analysis & Client Approval + Preview B */}
            <article className="bg-cream border border-umber/25 rounded-xl p-6 flex flex-col justify-between space-y-5 min-w-0">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Scope Impact Analysis &amp; Client Approval</span>
                  </span>
                </div>
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-plum">
                  Understand the Impact Before You Agree.
                </h3>
                <p className="text-sm text-charcoal/80 leading-relaxed">
                  Evaluate how accepted scope changes affect effort, budget and
                  deadlines. Generate professional change requests and track client
                  approval.
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-charcoal/85">
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Effort &amp; cost assessment</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Calculated totals when data exists</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Change Request PDF export</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Manual approval &amp; version history</span>
                  </li>
                </ul>
              </div>

              {/* Preview B — Scope Impact Analysis (Illustrative example) */}
              <div className="rounded-xl border border-umber/25 bg-parchment/45 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-parchment/80 border-b border-umber/15 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-plum">
                    Scope Impact &amp; Change Request Preview
                  </span>
                  <span className="font-mono text-umber">Illustrative example</span>
                </div>

                <div className="p-3.5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-charcoal font-medium">
                      Accepted changes: <strong className="font-mono text-plum">2</strong>{' '}
                      (Admin dashboard, Launch Aug 15)
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded border bg-muted-rose/45 border-terracotta/45 text-umber">
                      Awaiting Client Approval
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-lg bg-cream border border-umber/20 space-y-0.5">
                      <p className="text-[11px] text-umber">Additional effort</p>
                      <p className="font-semibold text-charcoal">5 working days</p>
                      <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-parchment text-umber border-umber/25">
                        Entered by freelancer
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-cream border border-plum/25 space-y-0.5">
                      <p className="text-[11px] text-plum">Original &rarr; Revised budget</p>
                      <p className="font-semibold text-plum">
                        ₹25,000 &rarr; ₹30,000
                      </p>
                      <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-plum/10 text-plum border-plum/25">
                        System-calculated
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-cream border border-umber/20 space-y-0.5">
                      <p className="text-[11px] text-umber">Deadline impact</p>
                      <p className="font-semibold text-charcoal">
                        May 10, 2027 &rarr; Aug 15, 2027
                      </p>
                      <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-parchment text-umber border-umber/25">
                        Entered by freelancer
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-cream border border-dashed border-umber/35 space-y-0.5">
                      <p className="text-[11px] text-umber">Dependencies</p>
                      <p className="font-medium italic text-charcoal/75">Not provided</p>
                      <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border border-dashed border-umber/30 bg-parchment/50 text-charcoal/70">
                        Never guessed
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-cream border border-umber/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-plum">
                      CR-v1 &middot; Change Request PDF ready
                    </span>
                    <span className="text-umber">
                      Approval logged manually by user (no auto-approval)
                    </span>
                  </div>
                </div>
              </div>
            </article>
          </div>

          {/* Core Platform Feature Grid */}
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {IMPLEMENTED_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <article
                  key={feat.title}
                  className="bg-cream border border-umber/20 rounded-xl p-5 space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-lg bg-parchment border border-umber/20 text-plum flex items-center justify-center">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-plum">{feat.title}</h3>
                  <p className="text-xs text-charcoal/75 leading-relaxed">
                    {feat.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* SECTION 5 — WHY BRIEFREADY */}
        <section id="why-briefready" className="border-y border-umber/15 bg-cream/65">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                Why BriefReady
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                BriefReady does not silently fill gaps or approve changes. It makes
                scope evidence and impact explicit.
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-parchment/70 border border-umber/25 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-umber">
                  <HelpCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <h3 className="text-base font-semibold">Assumption-driven scoping</h3>
                </div>
                <ul className="space-y-2.5 text-sm text-charcoal/80">
                  <li className="flex items-start gap-2">
                    <span className="text-umber font-bold mt-0.5">&times;</span>
                    <span>
                      Turns &ldquo;modern website&rdquo; into unverified page counts and
                      extra dashboards.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-umber font-bold mt-0.5">&times;</span>
                    <span>
                      Treats &ldquo;order online&rdquo; as confirmed payment integration
                      without asking.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-umber font-bold mt-0.5">&times;</span>
                    <span>
                      Lets follow-up client requests slip into work without cost,
                      deadline, or approval records.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-umber font-bold mt-0.5">&times;</span>
                    <span>
                      Accepts undecided replies like &ldquo;we haven&apos;t decided
                      yet&rdquo; as settled scope.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="bg-cream border-2 border-plum/30 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-plum">
                  <ShieldCheck
                    className="w-5 h-5 text-terracotta shrink-0"
                    aria-hidden="true"
                  />
                  <h3 className="text-base font-semibold">
                    BriefReady evidence-driven scoping
                  </h3>
                </div>
                <ul className="space-y-2.5 text-sm text-charcoal/85">
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-plum shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      Requires verbatim quote verification and claim-support checks for
                      Confirmed items, downgrading unsupported claims to Unclear.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-plum shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      Compares follow-up messages against confirmed scope with exact
                      quote offsets before any requirement changes.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-plum shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      Calculates budget and effort totals only from provided inputs and
                      keeps missing details marked <strong>&ldquo;Not provided&rdquo;</strong>{' '}
                      or <strong>&ldquo;To be confirmed&rdquo;</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-plum shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      Exports server-validated Brief &amp; Change Request PDFs and logs
                      manual client approval alongside restorable brief versions.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6 — FINAL CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="bg-plum text-cream rounded-2xl p-8 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="max-w-xl space-y-2">
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight">
                Manage scope from the first request to final change approval.
              </h2>
              <p className="text-sm text-cream/80 leading-relaxed">
                Open the workspace immediately—no sign-up, account, or password
                required. Clarify initial requirements, track scope changes, and export
                evidence-backed PDFs.
              </p>
            </div>
            <div className="shrink-0">
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-md bg-terracotta hover:bg-umber text-cream text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cream"
              >
                <span>
                  {hasActiveAnalysis ? 'Return to Workspace' : 'Open Workspace'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* SECTION 7 — FOOTER */}
      <footer className="border-t border-umber/20 bg-cream">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="space-y-2 max-w-sm">
            <BriefReadyBrand />
            <p className="text-xs text-charcoal/75 leading-relaxed">
              Evidence-driven project scope management for freelancers and small
              development teams.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-charcoal/80">
            <a href="#how-it-works" className="hover:text-plum transition-colors">
              How it works
            </a>
            <a href="#features" className="hover:text-plum transition-colors">
              Features
            </a>
            <a href="#why-briefready" className="hover:text-plum transition-colors">
              Why BriefReady
            </a>
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="text-plum font-semibold hover:text-terracotta transition-colors"
            >
              Workspace
            </button>
            <a
              href="https://github.com/pateljulsi-oss/BriefReady"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-plum transition-colors"
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </div>
        </div>

        <div className="border-t border-umber/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-umber">
            <span>&copy; 2026 BriefReady &middot; TEAM ELVORA &middot; MIT License</span>
            <span>Stateless backend &middot; Browser-local draft &amp; version history</span>
          </div>
        </div>
      </footer>
    </div>
  );
}