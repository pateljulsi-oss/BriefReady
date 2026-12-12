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
    title: 'Unclear expectations & rework',
    description:
      'When developers or generic AI tools silently guess missing scope, clients assume those guesses were agreed facts—leading to costly revisions.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Paste the client’s request',
    description:
      'Drop in any email, chat message, or project note without creating an account.',
  },
  {
    step: '02',
    title: 'Analyse requirements & evidence',
    description:
      'Gemini extracts structured items while Python checks verbatim quotes, polarity, and claim support.',
  },
  {
    step: '03',
    title: 'Review Confirmed, Unclear & Missing',
    description:
      'Items with verifiable evidence highlight their exact phrase in the original request; unsupported items are downgraded to Unclear with a reason.',
  },
  {
    step: '04',
    title: 'Clarify & catch contradictions',
    description:
      'Keep human confirmation distinct from AI extraction, flag incomplete or conflicting replies, and generate follow-ups.',
  },
  {
    step: '05',
    title: 'Export PDF & track versions',
    description:
      'Produce an editable brief with "To be confirmed" fields, track meaningful versions, and export server-verified PDF, Markdown, or TXT.',
  },
];

const IMPLEMENTED_FEATURES = [
  {
    icon: FileSearch,
    title: 'Evidence-backed extraction',
    description:
      'Items with verifiable evidence display exact source quotes and offsets; unsupported findings are downgraded to Unclear with an explanation.',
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
      'Deterministic Python rules check quotes, title/description support, exclusions, and contradictory statements.',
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
      'Tracks 4 states, catches incomplete or conflicting replies, suggests follow-ups, and logs answer history.',
  },
  {
    icon: ClipboardCheck,
    title: 'Confirmed-only project brief',
    description:
      'Renders a structured editable brief where every unsettled decision remains clearly marked "To be confirmed".',
  },
  {
    icon: CheckCircle2,
    title: 'Synced deliverables checklist',
    description:
      'Builds checkable deliverables from confirmed requirements and lets you manage custom deliverable items.',
  },
  {
    icon: Download,
    title: 'PDF, Markdown & version history',
    description:
      'Download a server-revalidated multi-page PDF, export .md/.txt, and inspect or restore browser-local brief versions.',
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
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-umber/25 bg-cream text-xs font-medium text-umber">
                <span className="w-1.5 h-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                <span>Evidence-driven scope intelligence &middot; No login required</span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl font-semibold tracking-[-0.025em] text-plum leading-[1.1]">
                Build with clarity. Not assumptions.
              </h1>

              <p className="text-base sm:text-[17px] text-charcoal/80 leading-relaxed max-w-xl">
                BriefReady converts vague client requests into evidence-backed project
                scopes. Confirmed requirements trace directly to verifiable client
                wording, while every unresolved decision stays transparently marked{' '}
                <strong className="font-semibold text-plum">To be confirmed</strong>.
              </p>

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
                  <span>Saved browser draft from {new Date(savedDraftAt).toLocaleDateString()}.</span>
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

            {/* Product Workspace Preview Card */}
            <div className="lg:col-span-6">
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
                      <p className="mt-1 text-umber">
                        Marked To be confirmed
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-umber/15 flex items-center justify-between text-xs text-umber">
                    <span>No payment or page count invented</span>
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
              Guessing missing scope creates silent risk before code is written.
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-charcoal/75 leading-relaxed">
              Most misunderstandings happen during intake—when incomplete client notes
              are turned into confident-sounding proposals.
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

        {/* SECTION 3 — HOW IT WORKS */}
        <section
          id="how-it-works"
          className="border-y border-umber/15 bg-cream/65"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                How It Works
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                Five structured steps from raw message to verified brief.
              </h2>
            </div>

            <ol className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {WORKFLOW_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="bg-cream border border-umber/20 rounded-xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <span className="inline-block font-mono text-xs font-semibold px-2 py-0.5 rounded bg-parchment border border-umber/25 text-terracotta">
                      Step {item.step}
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-plum leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs text-charcoal/75 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* SECTION 4 — FEATURES */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
              Capabilities
            </p>
            <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
              Built for scope verification, not generic text generation.
            </h2>
          </div>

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
        <section
          id="why-briefready"
          className="border-y border-umber/15 bg-cream/65"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-3xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-terracotta font-semibold">
                Why BriefReady
              </p>
              <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-plum">
                BriefReady does not silently fill gaps in a client&apos;s request. It makes
                uncertainty visible.
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-parchment/70 border border-umber/25 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-umber">
                  <HelpCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <h3 className="text-base font-semibold">
                    Assumption-driven scoping
                  </h3>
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
                      Produces fluent paragraphs with no link back to the client’s words.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-umber font-bold mt-0.5">&times;</span>
                    <span>
                      Accepts undecided replies like &ldquo;we haven&apos;t decided yet&rdquo;
                      as settled scope.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="bg-cream border-2 border-plum/30 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 text-plum">
                  <ShieldCheck className="w-5 h-5 text-terracotta shrink-0" aria-hidden="true" />
                  <h3 className="text-base font-semibold">
                    BriefReady evidence-driven scoping
                  </h3>
                </div>
                <ul className="space-y-2.5 text-sm text-charcoal/85">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Requires verbatim quote verification and claim-support checks for
                      Confirmed items, and explains when evidence cannot be verified.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Downgrades unsupported findings to Unclear and checks independent
                      missing-decision slots across 9 categories.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Keeps every unresolved decision visible and labeled{' '}
                      <strong>&ldquo;To be confirmed&rdquo;</strong> in the brief.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Keeps human confirmation distinct from AI extraction and exports
                      server-revalidated PDF briefs with browser-local version tracking.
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
                Ready to clarify your next client request?
              </h2>
              <p className="text-sm text-cream/80 leading-relaxed">
                Open the workspace immediately—no sign-up, account, or password
                required. Paste a request or test the built-in sample right away.
              </p>
            </div>
            <div className="shrink-0">
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-md bg-terracotta hover:bg-umber text-cream text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cream"
              >
                <span>Open Workspace</span>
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
              Evidence-driven project scope intelligence for freelancers and small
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
