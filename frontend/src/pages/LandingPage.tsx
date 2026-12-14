import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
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
  'Verify',
  'Clarify',
  'Brief',
  'Scope Changes',
  'Impact & Approval',
  'Traceability',
];

const PROBLEM_POINTS = [
  {
    title: 'Vague client requirements',
    description:
      'Requests arrive as short messages like "build a modern portal ASAP" without defining layout, features, or concrete timelines.',
  },
  {
    title: 'Missing project decisions',
    description:
      'Essential details—page counts, user roles, copy ownership, hosting, and acceptance criteria—stay unstated until development stalls.',
  },
  {
    title: 'Unmanaged scope creep & lost history',
    description:
      'Follow-up messages add features, shift deadlines, or contradict earlier agreements without clear cost, approval, or traceability records.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Analyze the client request',
    detail:
      'Paste the raw email or chat message and extract candidate requirements into a structured intake.',
  },
  {
    step: '02',
    title: 'Verify evidence & uncertainty',
    detail:
      'Match quotes verbatim against the original text and downgrade unsupported or vague claims.',
  },
  {
    step: '03',
    title: 'Clarify missing decisions',
    detail:
      'Ask prioritized questions and validate answers against vagueness, gaps, and contradictions.',
  },
  {
    step: '04',
    title: 'Generate brief & deliverables',
    detail:
      'Produce an editable brief keeping unsettled items "To be confirmed" and sync deliverables.',
  },
  {
    step: '05',
    title: 'Detect scope changes',
    detail:
      'Compare new client messages against confirmed scope for additions, edits, conflicts, and removals.',
  },
  {
    step: '06',
    title: 'Assess impact & change request',
    detail:
      'Estimate effort, cost, revised budget, and manual deadlines for accepted changes and export PDF.',
  },
  {
    step: '07',
    title: 'Track approval & versions',
    detail:
      'Manually record client approval status against Change Request revisions and brief snapshots.',
  },
  {
    step: '08',
    title: 'Trace requirements end to end',
    detail:
      'Follow every requirement from source quote through clarifications, deliverables, and changes.',
  },
];

const TRACEABILITY_PREVIEW_ROWS = [
  {
    id: 'REQ-C1',
    title: 'Online consultation booking',
    status: 'Confirmed',
    statusClass: 'bg-plum text-cream border-plum',
    evidence: '"book consultations online" (verified)',
    briefSection: 'Confirmed features',
    deliverable: 'D1 · Online booking',
  },
  {
    id: 'REQ-U1',
    title: 'Visual style ("modern")',
    status: 'Needs Clarification',
    statusClass: 'bg-parchment text-umber border-terracotta/45',
    evidence: '"modern" (verified · vague)',
    briefSection: 'Needs mapping (Q1)',
    deliverable: 'Optional / N/A',
  },
  {
    id: 'REQ-M1',
    title: 'Target launch date',
    status: 'Unresolved',
    statusClass: 'bg-muted-rose/45 text-umber border-umber/35',
    evidence: 'Not in original text',
    briefSection: 'Needs mapping (Q2)',
    deliverable: 'Optional / N/A',
  },
  {
    id: 'REQ-C3',
    title: 'Launch May 10, 2027',
    status: 'Superseded',
    statusClass: 'bg-parchment/70 text-charcoal/75 border-umber/30',
    evidence: 'Replaced by ACC-1 (v2 / CR-v1)',
    briefSection: 'Deadline (historical)',
    deliverable: 'Optional / N/A',
  },
];

const CORE_FOUNDATION_ITEMS = [
  {
    icon: FileSearch,
    title: 'Quote & claim verification',
    description:
      'Confirmed items require an exact quote and grounded claim check; unverified AI suggestions are downgraded to Unclear.',
  },
  {
    icon: CheckSquare,
    title: '9-category gap detection',
    description:
      'Checks independent slots across project type, pages, features, content, design, deadline, constraints, responsibilities, and done criteria.',
  },
  {
    icon: MessageSquareMore,
    title: 'Clarification validation',
    description:
      'Blocks undecided, vague, invalid-date, incomplete multi-part, or conflicting replies and triggers targeted follow-up questions.',
  },
  {
    icon: ClipboardCheck,
    title: 'Brief & browser persistence',
    description:
      'Exports server-revalidated Project Brief PDFs, Markdown, and text while keeping local autosave, drafts, and recovery in your browser.',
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
            <div className="lg:col-span-6 space-y-5 min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-umber/25 bg-cream text-xs font-medium text-umber">
                <span className="w-1.5 h-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                <span>Evidence-Based Project Briefs</span>
              </div>

              <h1 className="font-serif text-3xl sm:text-[42px] font-semibold tracking-[-0.025em] text-plum leading-[1.12]">
                BriefReady turns informal client requests into evidence-backed project
                briefs and helps freelancers control changing project scope.
              </h1>

              <p className="text-base sm:text-[17px] text-charcoal/80 leading-relaxed max-w-xl">
                From the first client request to every scope change, decision and
                approval — keep your project requirements connected and traceable, while
                unsettled items stay transparently marked{' '}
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
                  href="#features"
                  className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] rounded-md border border-plum/25 bg-cream hover:bg-parchment text-plum text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                >
                  Explore features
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
                    <span>Tracks initial brief through scope changes &amp; traceability</span>
                    <span className="font-mono text-[11px] text-plum font-medium">
                      Quotes verified verbatim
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
              as settled, and grow mid-project when client changes aren&apos;t traced against
              effort, cost, approval, and brief coverage.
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

        {/* SECTION 3 — HOW IT WORKS (8-STEP COMPLETE LIFECYCLE) */}
        <section id="how-it-works" className="border-y border-umber/15 bg-cream/65">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                How It Works
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                Eight connected stages across the full scope lifecycle.
              </h2>
              <p className="mt-2 text-sm text-charcoal/75 leading-relaxed">
                From raw intake to verified brief, controlled scope changes, manual
                client approval, and end-to-end requirement traceability.
              </p>
            </div>

            <ol className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {WORKFLOW_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="bg-cream border border-umber/20 rounded-xl p-5 flex flex-col justify-between space-y-2.5"
                >
                  <div>
                    <span className="inline-block font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-parchment border border-umber/25 text-terracotta">
                      Step {item.step}
                    </span>
                    <h3 className="mt-2.5 text-sm font-semibold text-plum leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-charcoal/80 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* SECTION 4 — THREE MAJOR FEATURES + CORE FOUNDATION */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                Core Capabilities
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                Built to control changing scope, assess impact, and keep every requirement traceable.
              </h2>
            </div>

            <nav
              aria-label="Feature sections"
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
            >
              <a
                href="#feature-scope-changes"
                className="px-3 py-1.5 rounded-full bg-cream border border-umber/25 text-plum hover:bg-parchment transition-colors"
              >
                Scope Change Detection
              </a>
              <a
                href="#feature-scope-impact"
                className="px-3 py-1.5 rounded-full bg-cream border border-umber/25 text-plum hover:bg-parchment transition-colors"
              >
                Impact &amp; Approval
              </a>
              <a
                href="#feature-traceability"
                className="px-3 py-1.5 rounded-full bg-cream border border-umber/25 text-plum hover:bg-parchment transition-colors"
              >
                Requirement Traceability
              </a>
            </nav>
          </div>

          {/* Feature 1 — Scope Change Detection */}
          <article
            id="feature-scope-changes"
            className="bg-cream border border-umber/25 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
          >
            <div className="lg:col-span-5 space-y-3.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Feature 01 · Scope Change Detection</span>
              </span>
              <h3 className="font-serif text-2xl font-semibold text-plum leading-snug">
                Never lose track of changing requirements.
              </h3>
              <p className="text-sm text-charcoal/80 leading-relaxed">
                Compare new client follow-up messages against your existing confirmed
                project scope. Every detected change links to verbatim evidence in the new
                message and waits for explicit human review before modifying your brief
                or deliverables.
              </p>
              <p className="text-xs text-umber bg-parchment/70 border border-umber/20 rounded-lg px-3 py-2 leading-relaxed">
                <strong>No false removals:</strong> Missing information in a later
                message is never automatically treated as a removal—only explicit removal
                language is flagged for review.
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-charcoal/85">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Newly added requirements</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Modified requirements</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Conflicts &amp; potential removals</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Accept, Clarify, or Reject review</span>
                </li>
              </ul>
            </div>

            {/* Preview 1 — Scope Changes Comparison (Illustrative example) */}
            <div className="lg:col-span-7 min-w-0 rounded-xl border border-umber/25 bg-parchment/45 overflow-hidden">
              <div className="px-4 py-2.5 bg-parchment/80 border-b border-umber/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-plum">
                  Scope Changes Comparison
                </span>
                <span className="font-mono text-umber">Illustrative example</span>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-umber">
                    Confirmed baseline:
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cream border border-plum/20 text-plum font-mono text-[10px]">
                    C1 · Homepage
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cream border border-plum/20 text-plum font-mono text-[10px]">
                    C2 · No online payments
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cream border border-plum/20 text-plum font-mono text-[10px]">
                    C3 · Blog page
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-cream border border-umber/20 text-charcoal/85 leading-relaxed">
                  <span className="font-semibold text-plum">New client message: </span>
                  &ldquo;Add an admin dashboard, move launch to August 15, 2027, include
                  Stripe checkout, and remove the blog page.&rdquo;
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-cream border border-plum/30 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                        Added
                      </span>
                      <span className="font-mono text-[10px] text-umber">
                        chars 0–22
                      </span>
                    </div>
                    <p className="font-semibold text-charcoal">Admin dashboard</p>
                    <p className="italic text-plum/85">&ldquo;Add an admin dashboard&rdquo;</p>
                    <p className="text-[10px] font-medium text-plum pt-0.5">
                      Review state: Accepted into brief
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-terracotta/40 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-terracotta/15 border border-terracotta/45 text-umber">
                        Changed
                      </span>
                      <span className="font-mono text-[10px] text-umber">
                        chars 24–54
                      </span>
                    </div>
                    <p className="font-semibold text-charcoal">
                      Launch August 15, 2027
                    </p>
                    <p className="italic text-plum/85">
                      &ldquo;move launch to August 15, 2027&rdquo;
                    </p>
                    <p className="text-[10px] font-medium text-umber pt-0.5">
                      Review state: Pending human review
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-terracotta/60 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-terracotta text-cream">
                        Conflict
                      </span>
                      <span className="font-mono text-[10px] text-umber">
                        vs C2
                      </span>
                    </div>
                    <p className="font-semibold text-charcoal">Stripe checkout</p>
                    <p className="italic text-plum/85">&ldquo;include Stripe checkout&rdquo;</p>
                    <p className="text-[10px] font-medium text-umber pt-0.5">
                      Review options: Accept · Clarify · Reject
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-dashed border-umber/45 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-muted-rose/55 border border-umber/35 text-umber">
                        Potential removal
                      </span>
                      <span className="font-mono text-[10px] text-umber">
                        vs C3
                      </span>
                    </div>
                    <p className="font-semibold text-charcoal">Remove: Blog page</p>
                    <p className="italic text-plum/85">&ldquo;remove the blog page&rdquo;</p>
                    <p className="text-[10px] font-medium text-umber pt-0.5">
                      Homepage (unmentioned) stays unchanged
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </article>

          {/* Feature 2 — Scope Impact Analysis & Client Approval */}
          <article
            id="feature-scope-impact"
            className="bg-cream border border-umber/25 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
          >
            <div className="lg:col-span-5 space-y-3.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Feature 02 · Scope Impact Analysis &amp; Client Approval</span>
              </span>
              <h3 className="font-serif text-2xl font-semibold text-plum leading-snug">
                Understand the impact before agreeing to a change.
              </h3>
              <p className="text-sm text-charcoal/80 leading-relaxed">
                Only accepted scope changes enter an impact assessment. Enter optional
                original and additional effort or budget, calculate revised totals
                deterministically when both figures exist, enter manual calendar deadlines,
                and export a structured Change Request PDF.
              </p>
              <p className="text-xs text-umber bg-parchment/70 border border-umber/20 rounded-lg px-3 py-2 leading-relaxed">
                <strong>Manual approval record:</strong> Approval status and decision
                dates are recorded manually by the freelancer—BriefReady does not send
                digital signatures or mark documents client-approved automatically.
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-charcoal/85">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Original &amp; additional effort</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Original &amp; revised budget</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Manual deadlines &amp; CR PDF</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Approval status &amp; history log</span>
                </li>
              </ul>
            </div>

            {/* Preview 2 — Scope Impact & Approval Summary (Illustrative example) */}
            <div className="lg:col-span-7 min-w-0 rounded-xl border border-umber/25 bg-parchment/45 overflow-hidden">
              <div className="px-4 py-2.5 bg-parchment/80 border-b border-umber/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-plum">
                  Scope Impact &amp; Approval Summary
                </span>
                <span className="font-mono text-umber">Illustrative example</span>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-charcoal">
                    Change Request <strong className="font-mono text-plum">CR-v1</strong>{' '}
                    &middot; 1 accepted change
                  </span>
                  <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded border bg-muted-rose/45 border-terracotta/45 text-umber">
                    Awaiting Client Approval
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1">
                    <p className="text-[11px] text-umber">Effort impact</p>
                    <p className="font-semibold text-charcoal">
                      30 + 5 = <span className="text-plum">35 working days</span>
                    </p>
                    <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-plum/10 text-plum border-plum/25">
                      System-calculated from freelancer inputs
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-plum/25 space-y-1">
                    <p className="text-[11px] text-plum">Original &rarr; Revised budget</p>
                    <p className="font-semibold text-plum">
                      ₹25,000 + ₹5,000 = ₹30,000
                    </p>
                    <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-plum/10 text-plum border-plum/25">
                      System-calculated (Original + Additional)
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1">
                    <p className="text-[11px] text-umber">Deadlines (manual only)</p>
                    <p className="font-semibold text-charcoal">
                      May 10, 2027 &rarr; August 15, 2027
                    </p>
                    <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border bg-parchment text-umber border-umber/25">
                      Entered by freelancer
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-cream border border-dashed border-umber/35 space-y-1">
                    <p className="text-[11px] text-umber">Dependencies &amp; missing fields</p>
                    <p className="font-medium italic text-charcoal/75">Not provided</p>
                    <span className="inline-block text-[10px] px-1.5 py-0.5 rounded border border-dashed border-umber/30 bg-parchment/50 text-charcoal/70">
                      Never invented or auto-filled
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-plum flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-terracotta" aria-hidden="true" />
                      <span>Manual approval history (append-only)</span>
                    </span>
                    <span className="font-mono text-umber">Change Request PDF ready</span>
                  </div>
                  <p className="text-charcoal/80">
                    APR-1: Draft &rarr; Awaiting Client Approval (linked to CR-v1;
                    exporting PDF does not mark approved)
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Feature 3 — Requirement Traceability */}
          <article
            id="feature-traceability"
            className="bg-cream border border-umber/25 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
          >
            <div className="lg:col-span-5 space-y-3.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Feature 03 · Requirement Traceability</span>
              </span>
              <h3 className="font-serif text-2xl font-semibold text-plum leading-snug">
                Every requirement has a traceable history.
              </h3>
              <p className="text-sm text-charcoal/80 leading-relaxed">
                See exactly where every requirement came from and verify whether it is
                represented in your project brief and deliverables. BriefReady connects
                each requirement across original client quotes, clarification decisions,
                accepted scope changes, and version history.
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-charcoal/85">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Verified client evidence quotes</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Clarifications &amp; decisions</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Brief sections &amp; deliverables</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Accepted changes &amp; versions</span>
                </li>
              </ul>
              <p className="text-xs text-umber bg-parchment/70 border border-umber/20 rounded-lg px-3 py-2 leading-relaxed">
                <strong>Clear status visibility:</strong> Separates Confirmed, Needs
                Clarification, Unresolved, and Superseded items while flagging
                traceability gaps and active scope coverage.
              </p>
            </div>

            {/* Preview 3 — Requirement Traceability Table & Coverage (Illustrative example) */}
            <div className="lg:col-span-7 min-w-0 rounded-xl border border-umber/25 bg-parchment/45 overflow-hidden">
              <div className="px-4 py-2.5 bg-parchment/80 border-b border-umber/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-plum">
                  Requirement Traceability Matrix &amp; Coverage
                </span>
                <span className="font-mono text-umber">Illustrative example</span>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="px-2.5 py-2 rounded bg-cream border border-plum/25">
                    <span className="text-plum">Confirmed</span>
                    <strong className="block font-mono text-sm text-plum">1</strong>
                  </div>
                  <div className="px-2.5 py-2 rounded bg-cream border border-terracotta/35">
                    <span className="text-umber">Needs Clarification</span>
                    <strong className="block font-mono text-sm text-terracotta">1</strong>
                  </div>
                  <div className="px-2.5 py-2 rounded bg-cream border border-umber/25">
                    <span className="text-umber">Unresolved</span>
                    <strong className="block font-mono text-sm text-umber">1</strong>
                  </div>
                  <div className="px-2.5 py-2 rounded bg-cream border border-umber/20">
                    <span className="text-umber">Superseded</span>
                    <strong className="block font-mono text-sm text-charcoal">1</strong>
                  </div>
                </div>

                {/* Responsive Rows: Stacked on mobile, compact table on sm+ */}
                <div className="sm:hidden space-y-2">
                  {TRACEABILITY_PREVIEW_ROWS.map((row) => (
                    <div
                      key={row.id}
                      className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-plum">{row.id}</span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${row.statusClass}`}
                        >
                          {row.status}
                        </span>
                      </div>
                      <p className="font-semibold text-charcoal">{row.title}</p>
                      <p className="text-[11px] text-plum/85">{row.evidence}</p>
                      <p className="text-[11px] text-umber">
                        Brief: {row.briefSection} &middot; Deliverable: {row.deliverable}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="hidden sm:block rounded-lg border border-umber/20 overflow-hidden bg-cream">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-plum text-cream">
                      <tr>
                        <th className="px-2.5 py-2 font-semibold">ID</th>
                        <th className="px-2.5 py-2 font-semibold">Requirement</th>
                        <th className="px-2.5 py-2 font-semibold">Status</th>
                        <th className="px-2.5 py-2 font-semibold">Brief &amp; Deliverable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-umber/15">
                      {TRACEABILITY_PREVIEW_ROWS.map((row) => (
                        <tr key={row.id}>
                          <td className="px-2.5 py-2 font-mono font-semibold text-plum whitespace-nowrap">
                            {row.id}
                          </td>
                          <td className="px-2.5 py-2">
                            <p className="font-semibold text-charcoal">{row.title}</p>
                            <p className="text-plum/80 italic">{row.evidence}</p>
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <span
                              className={`inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${row.statusClass}`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="px-2.5 py-2 text-charcoal/85">
                            <p>{row.briefSection}</p>
                            <p className="text-umber">{row.deliverable}</p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 rounded-lg bg-cream border border-umber/20 space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-plum">
                      Coverage &amp; traceability gaps
                    </span>
                    <span className="font-mono text-plum">
                      33% active covered &middot; 2 open gaps
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-umber/15 overflow-hidden">
                    <div className="h-full bg-plum w-1/3" />
                  </div>
                  <p className="text-umber">
                    Flags unmapped brief sections, missing deliverables, open
                    clarifications, and superseded items without counting unresolved work as
                    100% covered.
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Supporting Intake & Brief Foundation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {CORE_FOUNDATION_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="bg-cream border border-umber/20 rounded-xl p-5 space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-lg bg-parchment border border-umber/20 text-plum flex items-center justify-center">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-plum">{item.title}</h3>
                  <p className="text-xs text-charcoal/75 leading-relaxed">
                    {item.description}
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
                scope evidence, impact, and traceability explicit.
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
                      Loses track of which original quotes or changes produced each
                      deliverable.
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
                      Links every requirement across evidence, clarifications, brief
                      sections, deliverables, CR revisions, and manual approvals.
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
                Control changing scope from first request to traced approval.
              </h2>
              <p className="text-sm text-cream/80 leading-relaxed">
                Open the workspace immediately—no sign-up or account required. Clarify
                initial requirements, detect scope changes, assess impact, trace every
                decision, and export verified PDFs.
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
              Evidence-Based Project Briefs — structured scoping, scope change control,
              and requirement traceability for freelancers and small teams.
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