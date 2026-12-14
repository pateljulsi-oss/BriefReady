
# BriefReady

**Live application:** https://briefready-web.netlify.app/  
**Backend API (Vercel):** https://brief-ready-six.vercel.app/  
**GitHub repository:** https://github.com/pateljulsi-oss/BriefReady

BriefReady helps freelancers and small development teams turn a client's project request into an evidence-linked, editable scope brief, detect scope changes in follow-up messages, assess effort/budget/timeline impact, generate Change Request PDFs, and manually track client approval status.

> **Core principle: AI extracts. Python verifies. The client decides.**

BriefReady is designed to preserve uncertainty rather than fill gaps with plausible assumptions. All briefs, change requests, and manual approval logs are decision-support drafts for human review—not legally binding contracts or electronic signatures.

## The problem

Project requests often omit important decisions such as page structure, feature behaviour, content ownership, constraints, deadlines, responsibilities, and acceptance criteria. Later follow-up messages frequently add features, modify dates or budgets, or contradict earlier agreements. BriefReady makes gaps and scope changes visible with verbatim source evidence before work is scoped or modified.

## Complete product workflow

1. **Evidence-Based Analysis:** Paste the client's original request (up to 6,000 characters by default). Gemini extracts candidate requirements inside randomized prompt delimiters (`POST /analyze` or SSE `POST /analyze/stream`), while Python verifies verbatim quotes and exact source offsets, checks title/description claim support, detects vague wording and contradictions, and identifies missing decisions across 9 categories.
2. **Intelligent Clarification:** Review prioritized questions in the `Questions` tab (`awaiting_answer`, `answer_received_unresolved`, `needs_clarification`, `decision_confirmed`). Backend evaluation (`POST /clarify/evaluate`) blocks undecided, vague, incomplete multi-part, or contradictory replies from silently confirming scope and generates targeted follow-up questions with per-question history.
3. **Project Brief & Deliverables:** Edit brief fields, manage deliverables, export Markdown (`.md`), plain text (`.txt`), or a server-revalidated multi-page PDF (`POST /export/pdf`) where unsettled items remain clearly labeled **"To be confirmed"**.
4. **Scope Change Detection:** Open the **Scope Changes** tab, paste a new client follow-up message, and compare it (`POST /scope/compare`) against the established baseline scope (confirmed findings, confirmed clarifications, edited brief fields, and custom deliverables). Review each item individually with **Accept change**, **Keep for clarification**, or **Reject change** without treating absent items as removals.
5. **Scope Impact Analysis & Change Request PDF:** Open **Scope Impact** (eligible strictly for **accepted** changes) to enter optional original/additional cost, effort (`hours` or `working_days`), deadlines, dependencies, and assumptions. Deterministic TypeScript utilities calculate revised totals only when both inputs are present, label `"Entered by freelancer"` vs. `"System-calculated"` vs. `"Not provided"`, save append-only Change Request revisions (`CR-v1`, `CR-v2`, ...), and export a Change Request PDF (`POST /export/change-request/pdf`) that verifies exact source offsets on the backend.
6. **Manual Client Approval Tracking & Version History:** Manually transition approval states (`Draft` → `Awaiting Client Approval` → `Approved` / `Rejected` / `Revision Requested`) linked to a saved Change Request revision. Exporting a PDF never automatically marks a request approved, and accepting a new scope change after prior approval moves the working request to `Revision Requested` while preserving prior approved revisions in append-only `approvalHistory`. Restoring an earlier `BriefVersionSnapshot` never erases `changeRequestVersions` or `approvalHistory`.

## Decision categories

1. Project type
2. Pages
3. Features
4. Content
5. Design direction
6. Deadline
7. Constraints
8. Responsibilities
9. Definition of done

## Technology

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS 3, lucide-react.
- **Backend:** Python, FastAPI, Pydantic v2, pydantic-settings, httpx, ReportLab.
- **AI:** Google Gemini REST API with structured JSON response schema (used for initial requirement extraction; scope comparison, impact math, and PDF verification are deterministic).
- **Persistence:** Browser-local `localStorage` (autosave, named drafts, restorable brief versions, append-only CR revisions and approval history).
- **Hosting:** Netlify (frontend) and Vercel (backend, root directory `backend`).
- **Tests:** pytest (`backend/tests/`) and Vitest (`frontend/src/utils/*.test.ts`).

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
│   │   ├── scope_changes.py
│   │   └── vague_terms.py
│   └── tests/
│       ├── __init__.py
│       ├── conftest.py
│       ├── evaluation_dataset.json
│       ├── test_analyzer.py
│       ├── test_brief.py
│       ├── test_change_request_pdf.py
│       ├── test_clarify.py
│       ├── test_evaluation_domains.py
│       ├── test_evidence.py
│       ├── test_pdf.py
│       ├── test_questions.py
│       ├── test_rate_limit.py
│       └── test_scope_changes.py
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
        │   ├── ScopeChangesPanel.tsx
        │   ├── ScopeImpactPanel.tsx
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
            ├── scopeChanges.ts
            ├── scopeChanges.test.ts
            ├── scopeImpact.ts
            ├── scopeImpact.test.ts
            ├── versionHistory.ts
            └── versionHistory.test.ts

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

Open http://localhost:5173. The frontend uses http://127.0.0.1:8000 by default; set `VITE_API_URL` to point to a different backend.

## Configuration

Backend settings are read from `backend/.env` (copy `backend/.env.example` and fill in your own values; never commit `.env`):

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio API key; keep private | empty |
| `GEMINI_MODEL` | Preferred Gemini model | `gemini-3.5-flash-lite` |
| `MAX_REQUEST_CHARS` | Maximum request length | `6000` |
| `LLM_TIMEOUT_SECONDS` | Per-model HTTP read timeout setting | `10.0` |
| `TOTAL_ANALYSIS_BUDGET_SECONDS` | Overall backend model-analysis time budget | `24.0` |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins allowed by CORS | `http://localhost:5173,http://127.0.0.1:5173` |
| `TRUSTED_PROXY_IPS` | Comma-separated trusted reverse-proxy IPs/CIDRs for X-Forwarded-For | empty (ignored) |
| `TRUSTED_PROXY_HOPS` | Number of verified proxy hops counted from the right | `1` |

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Returns basic service status and endpoint pointers without exposing secrets. |
| GET | `/health` | Returns service status, whether an AI key is configured, and request limit (never returns the key). |
| POST | `/analyze` | Extracts and verifies findings, missing decisions, questions, brief fields, deliverables, evidence stats, and timings. |
| POST | `/analyze/stream` | Same analysis workflow with SSE progress, completion, and error events, plus disconnect cancellation. |
| POST | `/clarify/evaluate` | Evaluates a clarification answer for undecided phrasing, vague wording, incomplete multi-part coverage, and contradictions. |
| POST | `/scope/compare` | Compares a follow-up client message against confirmed baseline scope items with exact evidence offsets. |
| POST | `/export/pdf` | Re-validates quotes, claim support, clarification answers, brief provenance, and 9-category summary counts, returning application/pdf. |
| POST | `/export/change-request/pdf` | Validates exact source offsets for accepted scope changes, enforces provenance/missing-original rules and approval notices, and returns application/pdf. |

## Tests and build

Run backend tests from `backend/`:

```powershell
.venv\Scripts\Activate.ps1
pytest -v
```

Run frontend tests, TypeScript check, and production build from `frontend/`:

```powershell
npm run test
npx tsc -b
npm run build
```

## Limitations and responsible use

- English-first extraction and deterministic comparison rules; other languages may not be handled reliably.
- AI extraction and rule-based safeguards can still miss context or domain nuances and do not guarantee zero errors or hallucinations.
- Human review and explicit client confirmation are required before treating any brief or change request as final.
- Manual client approval tracking records status entered by the freelancer—it does not provide electronic signatures, automatic client approval, payment processing, or legally binding agreements.
- All drafts, version snapshots, Change Request revisions, and approval history are stored locally in the current browser (`localStorage`)—there are no user accounts, server-side databases, or cloud synchronization.
- Rate limiting is process-local in-memory and does not enforce a global quota across multiple serverless instances.

## Team

**Team ELVORA — UPL University of Sustainable Technology**

- Julsi Patel — Team Leader; Frontend Development and UI/UX.
- Pooja Jangid — Backend Development and AI Integration.
- Anjali Yadav — Validation, Testing and Integration.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
