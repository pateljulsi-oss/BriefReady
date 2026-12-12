# BriefReady

**Live application:** https://briefready-web.netlify.app/  
**Backend API (Vercel):** https://brief-ready-six.vercel.app/  
**GitHub repository:** https://github.com/pateljulsi-oss/BriefReady

BriefReady helps freelancers and small development teams turn a client's project request into an evidence-linked, editable scope brief. It separates what the client explicitly said from vague wording and decisions that still need an answer.

> **Core principle: AI extracts. Python verifies. The client decides.**

BriefReady is designed to preserve uncertainty rather than fill gaps with plausible assumptions. It is a decision-support draft, not a substitute for client approval or professional review.

## The problem

Project requests often omit important decisions such as page structure, feature behaviour, content ownership, constraints, deadlines, responsibilities, and acceptance criteria. A fluent AI-generated summary can make assumptions look like agreed requirements. BriefReady makes those gaps visible so they can be clarified before work is scoped.

## How it works

1. **Enter a client request.** Paste the original message or load the sample request. The backend accepts requests up to the configured character limit (6,000 by default).
2. **Extract candidate requirements.** Gemini returns structured candidate items with categories, descriptions, status, and verbatim evidence quotes, with real-time SSE stage progress (`connecting` → `preparing` → `calling_model` → `verifying`), cancellation, and multi-model fallback. Demo mode is separately available for the built-in sample workflow.
3. **Verify and classify.** Python checks evidence verbatim against the original request, applies deterministic vague-term, title/description claim-support, negation/polarity, and contradiction rules, and identifies missing decisions across 9 categories. Unsupported or ambiguous claims are downgraded to **Unclear** with an explanation and are never treated as confirmed.
4. **Review the workspace.** Findings, prioritized clarification questions, and the editable brief/checklist are presented in the workspace. Items with verifiable evidence support interactive source highlighting, and unresolved findings link directly to their clarification questions.
5. **Clarify and edit.** Human confirmation is kept distinct from AI extraction: users can save an answer as an unresolved note or confirm a decision (`POST /clarify/evaluate`). Incomplete, vague, or contradictory answers cannot be confirmed and generate targeted follow-up questions with per-question clarification history. The brief and deliverables stay synchronized with clarification state.
6. **Track versions, export PDF, or save locally.** Record meaningful version snapshots with `Before → After` diffs and one-click restore, download a server-revalidated multi-page PDF (`POST /export/pdf`), copy or export Markdown (`.md`) / plain text (`.txt`), or rely on browser-local autosave and named drafts.

## Requirement statuses

- **Confirmed:** explicitly stated and supported by verifiable wording and claim-support checks against the client's request.
- **Unclear:** the topic appears in the request with vague, ambiguous, or contradictory wording, or an AI suggestion was downgraded because its quote or description could not be verified.
- **Missing:** an important decision is not specified in the request and needs a client answer.

Items with verifiable evidence display exact source quotes and character offsets from the original request. Unsupported findings may be downgraded to **Unclear** (sometimes without an evidence span when no matching quote exists), and the system explains when evidence cannot be verified. Missing decisions do not receive invented evidence. The generated brief keeps unresolved information marked **“To be confirmed”** rather than silently filling it in.

## Decision categories

The current implementation uses **nine** categories:

1. Project type
2. Pages
3. Features
4. Content
5. Design direction
6. Deadline
7. Constraints
8. Responsibilities
9. Definition of done

The Round 1 plan described eight categories. Constraints was added during implementation to make budget, platform, technology, security, and performance restrictions explicit. This is an implementation refinement of the original scope-clarification concept, not a change to the product's central purpose.

## Main features

- Public landing page and guided analysis workspace (`Findings`, `Questions`, `Brief & Checklist`).
- Gemini structured extraction inside randomized prompt delimiters with retry and multi-model fallback across transient errors, timeouts, and invalid JSON/schema output within a 24-second backend budget.
- Explicit Demo mode for the sample workflow; live AI errors are not silently replaced with fabricated results, and failed runs offer retry or Demo mode recovery.
- Evidence quote verification against the original client message, with exact source offsets for verifiable spans.
- Deterministic vague-term detection, title and description claim-support checks, negation/polarity checks, capability isolation, and internal contradiction detection.
- Slot-based missing-decision checklist and prioritized clarification questions.
- Clarification intelligence with four states (`awaiting_answer`, `answer_received_unresolved`, `needs_clarification`, `decision_confirmed`), incomplete multi-part detection, contradiction detection, follow-up questions, and answer history.
- Editable project brief and synced deliverables checklist.
- Multi-page PDF export (`POST /export/pdf` via `reportlab`) that independently re-validates quotes, claim support, clarification answers, brief provenance, and the 9-category summary counts on the server before generating the PDF.
- Meaningful browser-local version history (`v1`, `v2`, ...) with field diffs, restore, debounced workspace autosave, and named draft saving in `localStorage`.
- Copy, Markdown (`.md`), and text (`.txt`) export.
- Streaming 4-stage analysis progress and disconnect cancellation through Server-Sent Events (SSE).

## Technology

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS 3, lucide-react.
- **Backend:** Python, FastAPI, Pydantic v2, pydantic-settings, httpx, ReportLab.
- **AI:** Google Gemini REST API with structured JSON response schema.
- **Hosting:** Netlify (frontend) and Vercel (backend, root directory `backend`).
- **Tests:** pytest (backend — 74 tests) and Vitest (frontend — 15 tests).

## Project structure

```text
BriefReady/
├── .gitignore
├── LICENSE
├── netlify.toml
├── README.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── analyzer.py
│   │   ├── brief.py
│   │   ├── checklist.py
│   │   ├── clarify.py
│   │   ├── config.py
│   │   ├── evidence.py
│   │   ├── main.py
│   │   ├── pdf_export.py
│   │   ├── questions.py
│   │   ├── schemas.py
│   │   └── vague_terms.py
│   └── tests/
│       ├── __init__.py
│       ├── conftest.py
│       ├── evaluation_dataset.json
│       ├── test_analyzer.py
│       ├── test_brief.py
│       ├── test_clarify.py
│       ├── test_evaluation_domains.py
│       ├── test_evidence.py
│       ├── test_pdf.py
│       ├── test_questions.py
│       └── test_rate_limit.py
└── frontend/
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.ts
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    ├── public/
    │   └── favicon.svg
    └── src/
        ├── App.tsx
        ├── index.css
        ├── main.tsx
        ├── vite-env.d.ts
        ├── components/
        │   ├── BriefReadyMark.tsx
        │   ├── PublicNavbar.tsx
        │   ├── VersionHistoryPanel.tsx
        │   └── WorkspaceHeader.tsx
        ├── pages/
        │   ├── CopyPage.tsx
        │   ├── LandingPage.tsx
        │   ├── PastePage.tsx
        │   └── ReviewPage.tsx
        ├── services/
        │   └── api.ts
        ├── types/
        │   └── analysis.ts
        └── utils/
            ├── clarification.ts
            ├── clarification.test.ts
            ├── versionHistory.ts
            └── versionHistory.test.ts
```

## Run locally

### Prerequisites

- Python 3.11 or newer
- Node.js LTS and npm
- A Google AI Studio API key for live Gemini analysis (optional for the explicit Demo mode)

### 1. Backend

In PowerShell:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Add your own `GEMINI_API_KEY` to `backend/.env` for live AI mode, then start the API:

```powershell
uvicorn app.main:app --reload --port 8000
```

The API will be available at http://127.0.0.1:8000.

### 2. Frontend

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the local Vite URL shown in the terminal (normally http://localhost:5173). The frontend uses `http://127.0.0.1:8000` as its development API fallback. To use a different backend, set `VITE_API_URL` in the frontend environment.

## Configuration

Backend settings are read from `backend/.env`. Copy `backend/.env.example` and provide your own values:

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio API key; keep private | empty |
| `GEMINI_MODEL` | Preferred Gemini model | `gemini-3.5-flash-lite` |
| `MAX_REQUEST_CHARS` | Maximum request length | `6000` |
| `LLM_TIMEOUT_SECONDS` | Per-model HTTP read timeout setting (the client caps an individual read timeout at 10 seconds) | `10` |
| `TOTAL_ANALYSIS_BUDGET_SECONDS` | Overall backend model-analysis time budget | `24` |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins allowed by CORS | `http://localhost:5173,http://127.0.0.1:5173` |
| `TRUSTED_PROXY_IPS` | Comma-separated trusted reverse-proxy IPs/CIDRs allowed to supply X-Forwarded-For | empty (ignored) |
| `TRUSTED_PROXY_HOPS` | Number of verified proxy hops counted from the right of X-Forwarded-For | `1` |

For production, configure the backend environment variables in the hosting provider. Include the deployed frontend origin in `ALLOWED_ORIGINS` (currently `https://briefready-web.netlify.app`) and set the frontend's `VITE_API_URL` to the deployed backend URL (`https://brief-ready-six.vercel.app`). Do not put the Gemini key in frontend variables or commit a real `.env` file.

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Returns basic service status and endpoint pointers without exposing secrets. |
| `GET` | `/health` | Returns service status, whether an AI key is configured, and the request character limit; it does not return the key. |
| `POST` | `/analyze` | Accepts `{ "request": "...", "demo_mode": false }` and returns structured findings, missing decisions, questions, brief fields, deliverables, evidence statistics, and timing information. |
| `POST` | `/analyze/stream` | Same analysis workflow with SSE progress, completion, and error events, plus disconnect cancellation. |
| `POST` | `/clarify/evaluate` | Evaluates a clarification answer for undecided phrasing, vague wording, incomplete multi-part coverage, and contradictions against confirmed scope. |
| `POST` | `/export/pdf` | Independently re-verifies quotes, claim support, clarification answers, brief provenance, and 9-category summary counts on the server and returns a multi-page `application/pdf` project brief. |

The backend validates empty/short and over-limit requests, applies a process-local in-memory rate limit, ignores `X-Forwarded-For` unless `TRUSTED_PROXY_IPS` is explicitly configured for a verified reverse proxy, and uses an explicit CORS allowlist.

Because the rate-limit counter is process-local, it is not shared across multiple serverless instances or cold starts.

## Tests and build

Run backend tests from the `backend/` directory (74 tests):

```powershell
.venv\Scripts\Activate.ps1
pytest -v
```

Run frontend tests (15 tests) and the production TypeScript/Vite build from `frontend/`:

```powershell
npm run test
npm run build
```

The backend evaluation dataset covers seven project-request domains. These are curated software test cases used for development checks; they are not a published benchmark, independent third-party evaluation, or evidence of real-world accuracy.

Automated tests verify implemented behaviours, not overall product effectiveness with real clients.

## Limitations and responsible use

- English-first extraction and rule patterns; other languages may not be handled reliably.
- AI extraction and deterministic verification can still miss context, miss subtle contradictions, or misinterpret domain-specific wording. An exact quote alone does not prove that an interpretation is correct.
- The claim-support, clarification, and vague-term checks are rule-based safeguards, not formal semantic proof or a guarantee of zero hallucinations.
- Human review and client confirmation are required before treating the brief as an agreement or delivery specification.
- Gemini availability and free-tier quotas can vary. Demo mode is for demonstrating the sample workflow, not a substitute for live model analysis.
- Rate limiting is process-local in-memory and does not enforce a global quota across multiple serverless instances; forwarded IP headers are only used when a verified proxy IP/CIDR is explicitly configured.
- Drafts and version history are stored only in the current browser (`localStorage`) when used locally; there are no user accounts, server-side project history, or cross-device sync.
- Formal interviews, surveys, and external user validation are not claimed as completed in this repository. The included evaluation data and automated tests should not be represented as completed user research.

## Future roadmap

- Optional encrypted workspaces and shareable read-only client clarification links (if multi-device persistence is introduced later).
- Multi-language request analysis and domain-customizable checklist templates.
- Direct client reply intake routed through BriefReady's clarification-intelligence checks.

## Team

**Team ELVORA — UPL University of Sustainable Technology**

- **Julsi Patel** — Team Leader; Frontend Development and UI/UX.
- **Pooja Jangid** — Backend Development and AI Integration.
- **Anjali Yadav** — Validation, Testing and Integration.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).