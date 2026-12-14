# BriefReady

**Live application:** https://briefready-web.netlify.app/  
**Repository:** https://github.com/pateljulsi-oss/BriefReady

BriefReady is an evidence-linked project scoping and scope-change management web application for freelancers and small development teams. It turns informal client project messages into structured, editable project briefs, flags ambiguous or missing decisions, tracks follow-up scope changes and their effort/budget/timeline impact, maps requirement traceability, and exports server-verified PDF documents.

> **Core principle:** AI extracts. Deterministic Python rules verify. The client and freelancer decide.

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Problem Statement](#2-problem-statement)
- [3. Key Features](#3-key-features)
- [4. How BriefReady Works](#4-how-briefready-works)
- [5. Workflow Explanation](#5-workflow-explanation)
- [6. AI Capabilities and Gemini Integration](#6-ai-capabilities-and-gemini-integration)
- [7. Evidence Verification and Requirement Traceability](#7-evidence-verification-and-requirement-traceability)
- [8. Scope Change and Impact Analysis](#8-scope-change-and-impact-analysis)
- [9. Approval and Version History](#9-approval-and-version-history)
- [10. Technology Stack](#10-technology-stack)
- [11. System Architecture](#11-system-architecture)
- [12. Project Directory Structure](#12-project-directory-structure)
- [13. Installation Prerequisites](#13-installation-prerequisites)
- [14. Environment Variable Configuration](#14-environment-variable-configuration)
- [15. Backend Setup](#15-backend-setup)
- [16. Frontend Setup](#16-frontend-setup)
- [17. Running the Application Locally](#17-running-the-application-locally)
- [18. Running Automated Tests](#18-running-automated-tests)
- [19. Production Build and Deployment](#19-production-build-and-deployment)
- [20. API Overview](#20-api-overview)
- [21. Security and Data Handling](#21-security-and-data-handling)
- [22. Known Limitations](#22-known-limitations)
- [23. Troubleshooting](#23-troubleshooting)
- [24. Future Improvements](#24-future-improvements)
- [25. Contributing](#25-contributing)
- [26. License](#26-license)

---

## 1. Project Overview

BriefReady is a stateless FastAPI + React/TypeScript application designed to keep software project scope grounded in verifiable client statements. Rather than assuming unstated requirements or silently treating vague wording as settled scope, BriefReady separates confirmed requirements from unclear wording and missing decisions across nine fixed decision categories:

1. Project type
2. Pages
3. Features
4. Content
5. Design direction
6. Deadline
7. Constraints
8. Responsibilities
9. Definition of done

All outputs—briefs, clarification notes, deliverables checklists, Change Request documents, and approval records—are decision-support drafts for human review and client confirmation.

---

## 2. Problem Statement

Freelance and small-team software projects frequently suffer from two avoidable failure modes:

- **Intake ambiguity:** Client messages often arrive as informal prose (for example, *"Build a modern website for my business ASAP and let clients book online"*) without page lists, payment rules, content ownership, constraints, or acceptance criteria. Treating vague adjectives or implied workflows as confirmed scope leads to rework and disputes.
- **Unmanaged scope evolution:** After initial agreement, clients send follow-up messages that add features, move deadlines, alter budgets, or contradict earlier exclusions. Without quote-level comparisons, structured impact estimates, and revision records, scope creep goes undocumented.

BriefReady addresses both problems by enforcing quote verification at intake, structured clarification validation, deterministic follow-up comparison, and transparent Change Request tracking.

---

## 3. Key Features

- **Evidence-Linked Extraction (`POST /analyze`, `POST /analyze/stream`):** Extracts candidate requirements using Gemini structured JSON output (or an explicit deterministic Demo Mode), then verifies verbatim substrings, character offsets, polarity, and claim support in Python.
- **Three-Way Finding Classification:** Categorizes items into **Confirmed** (quote + claim verified), **Unclear** (vague wording, contradictions, or downgraded AI claims), and **Missing** (slot-based gaps across 9 categories).
- **Clarification Evaluation (`POST /clarify/evaluate`):** Evaluates client answers across four states (`awaiting_answer`, `answer_received_unresolved`, `needs_clarification`, `decision_confirmed`), blocking undecided, vague, invalid-date, incomplete multi-part, and contradictory replies while supporting linked follow-up questions (`Q*-F*`).
- **Editable Project Brief & Synced Deliverables:** Populates confirmed fields only, preserves `"To be confirmed"` for unsettled slots, tags source provenance (`From client`, `Via Q*`, `Edited by you`), and exports `.md`, `.txt`, and server-revalidated `.pdf` files (`POST /export/pdf`).
- **Scope Change Detection (`POST /scope/compare`):** Compares follow-up client messages against established baseline scope and classifies clauses with exact character offsets as `added`, `changed`, `conflict`, `potential_removal`, or `needs_review`.
- **Scope Impact Analysis & Change Request PDF (`POST /export/change-request/pdf`):** Assesses accepted scope changes only, computes revised budget and effort totals when both inputs exist, keeps missing values marked `"Not provided"`, validates manual calendar deadlines, and exports Change Request PDFs.
- **Manual Client Approval & Revision History:** Tracks `Draft`, `Awaiting Client Approval`, `Approved`, `Rejected`, and `Revision Requested` transitions against append-only Change Request revisions (`CR-v1`, `CR-v2`, ...) alongside restorable brief snapshots (`v1`, `v2`, ...).
- **Requirement Traceability Matrix:** Links requirements (`REQ-*`) from original source quotes through clarifications, brief sections, deliverables, accepted scope changes, and coverage metrics, highlighting traceability gaps.
- **Browser-Local Persistence & Recovery:** Automatically saves active workspace state to `localStorage` (750 ms debounce), supports named browser drafts, prunes corrupted nested records, and preserves typed request text on recovery.

---

## 4. How BriefReady Works

BriefReady enforces a strict separation between **AI extraction** and **deterministic verification**:

1. **Untrusted-Data Boundary:** The client's raw text is wrapped in a randomized per-request XML-style tag before being sent to Gemini so directive phrases inside client messages cannot override system instructions.
2. **Deterministic Verification:** Python verifies that every `evidence_quote` exists verbatim in the unmodified `original_request` and checks whether the quote actually supports the extracted title, description, numbers, capability keywords, and polarity. Unsupported `confirmed` items are downgraded to `unclear` with an explanation.
3. **Interactive Clarification & Scope Control:** Unsettled items remain `"To be confirmed"` until a valid, non-contradictory answer is confirmed or a scope change is explicitly accepted by the user.
4. **Server-Side Export Trust Boundary:** Both PDF endpoints (`/export/pdf` and `/export/change-request/pdf`) re-verify client-submitted evidence, clarifications, category completeness counts, metric provenance, and manual calendar dates before generating the PDF.

---

## 5. Workflow Explanation

Inside the workspace (`WorkspaceHeader.tsx`), a project moves through six tabs:

1. **Paste / Intake (`PastePage.tsx`):** Paste a client message (up to 6,000 characters by default), click **Analyze request** for live Gemini streaming (`POST /analyze/stream`), or click **Demo mode** for the deterministic built-in sample.
2. **Findings (`ReviewPage.tsx`):** Inspect the unmodified client text with solid underlines (**Confirmed**) and dotted underlines (**Unclear**), click any highlight to trace exact character offsets, and review **Missing** slots.
3. **Questions (`ReviewPage.tsx`):** Record tentative answers with **Save note** (keeps the brief `"To be confirmed"`) or run backend validation with **Confirm decision** to promote settled decisions into the brief and deliverables. Add targeted follow-up questions when multi-part answers are incomplete.
4. **Brief & Checklist (`CopyPage.tsx`):** Edit brief fields inline, check off or add deliverables, inspect or restore `BriefVersionSnapshot` history (`VersionHistoryPanel.tsx`), and download `.md`, `.txt`, or server-revalidated `.pdf`.
5. **Scope Changes (`ScopeChangesPanel.tsx`):** Paste a client follow-up message and run **Compare with baseline**. Review each detected item with **Accept change**, **Keep for clarification**, or **Reject change**. Absent items are never assumed removed.
6. **Scope Impact (`ScopeImpactPanel.tsx`) & Requirement Traceability (`TraceabilityPanel.tsx`):** Assess effort, budget, and manual deadlines for accepted changes; save `CR-v*` revisions; export Change Request PDFs; manually log client approval states; and audit end-to-end requirement coverage and gaps.

---

## 6. AI Capabilities and Gemini Integration

- **Where AI is used:** Gemini is used **only** for initial candidate requirement extraction in `backend/app/analyzer.py`. Clarification evaluation, missing-decision detection, quote/claim verification, scope comparison, impact calculations, traceability mapping, and PDF revalidation are all deterministic.
- **Configured model & fallbacks:**
  - Default primary model: `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`, validated against `^[a-zA-Z0-9._-]+$`).
  - Automatic fallback pool (`FREE_TIER_MODEL_FALLBACKS`): `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-4-hydrogen`. Up to 3 candidate models total are attempted per request (the configured primary model plus up to 2 distinct fallbacks).
- **Structured output & thinking config:** Calls Gemini's `generateContent` REST endpoint (`v1beta`) with `responseMimeType: "application/json"`, a strict `GEMINI_RESPONSE_SCHEMA` (allowing only `confirmed` or `unclear` statuses), and `thinkingConfig` (`includeThoughts: false`, `thinkingLevel: "minimal"` or `"low"` depending on model).
- **Retry, timeout & failover:**
  - Primary model gets one schema-validation retry on invalid JSON/Pydantic validation errors; fallback models get one clean attempt each.
  - Timeouts or HTTP `404`, `429`, `500`, `502`, `503`, `504` errors fail over to the next candidate model when sufficient time remains in `TOTAL_ANALYSIS_BUDGET_SECONDS` (default `24.0` s). HTTP `400`, `401`, `403` and network errors (`httpx.HTTPError`) fail immediately without retrying.
  - Per-call execution is bounded by `min(LLM_TIMEOUT_SECONDS, max(1.0, remaining_budget - 0.3))`; the shared `httpx.AsyncClient` also applies a `min(LLM_TIMEOUT_SECONDS, 10.0)` default read timeout on the primary call.
  - If `GEMINI_API_KEY` is missing and `demo_mode` is `false`, the API returns HTTP `503` instead of silently falling back to demo data.
- **Accuracy & latency note:** Response times depend on Gemini API availability, and AI extraction plus rule checks can still miss domain nuances or context—human review is always required.

---

## 7. Evidence Verification and Requirement Traceability

### Evidence Verification (`backend/app/evidence.py`, `backend/app/vague_terms.py`)
- **Verbatim span matching:** `verify_quote` matches exact substrings (or case/whitespace-normalized slices) directly against `original_request` and records exact `[start, end]` character offsets.
- **Claim-support & polarity checks (`verify_claim_support`):**
  - Blocks prompt-injection directive quotes (`ignore previous instructions`, etc.) and hedging terms (`maybe`, `around`, `approximately`, `if possible`, etc.) from becoming `Confirmed`.
  - Rejects title/description polarity contradictions and prevents negated quotes (`no online payment`, `do not include login`) from confirming positive requirements.
  - Verifies numeric/quantity terms, explicit capability keywords (e.g., `stripe`, `paypal`, `admin`, `dashboard`, `gdpr`, `encryption`, `animations`), concrete temporal references for deadlines, >=50% title token overlap, and grounded description details.
- **Contradiction detection (`_flag_internal_contradictions`):** Downgrades conflicting confirmed deadlines or conflicting positive/negative capability claims to `unclear`.
- **Vague-term scanner (`detect_vague_terms`):** Deterministically flags subjective terms (`modern`, `simple`, `clean`, `ASAP`, `soon`, `quickly`, `fast`, `easy`, `user-friendly`, `professional`, `intuitive`, `seamless`, `scalable`, `cheap`/`affordable`, `high-performance`, `secure`, `a few`, etc.).

### Requirement Traceability (`frontend/src/utils/traceability.ts`, `TraceabilityPanel.tsx`)
- Assigns stable IDs (`REQ-C*`, `REQ-U*`, `REQ-M*`, `REQ-Q*`, `REQ-ACC-*`) across analysis updates and brief edits.
- Re-verifies evidence offsets against the source message; broken or unverified evidence blocks `Confirmed` status and surfaces a `broken_evidence` gap.
- Computes **Confirmed mapping coverage** and **Overall active scope coverage** (keeping `Needs Clarification` and `Unresolved` items in the denominator so coverage never reports 100% while open questions remain).
- Flags gaps (`missing_brief_section`, `missing_deliverable` for deliverable-applicable categories `project_type`, `pages`, `features`, `needs_clarification`, `superseded`, `broken_evidence`) and supports user-editable brief/deliverable mapping overrides and review notes.

---

## 8. Scope Change and Impact Analysis

### Scope Change Detection (`backend/app/scope_changes.py`, `frontend/src/utils/scopeChanges.ts`)
- Builds the active baseline from confirmed findings, confirmed clarification answers, user-edited brief fields, and custom deliverables (excluding superseded baseline IDs).
- Splits new client messages into clause spans with exact offsets and classifies each clause:
  - `added`: New requirement not in baseline.
  - `changed`: Modification to an existing deadline, budget, provider, or baseline item.
  - `conflict`: Opposite capability polarity or contradicting constraint against existing confirmed scope.
  - `potential_removal`: Explicit removal wording (`remove`, `drop`, `cut`, `delete`, etc.) matched to an existing baseline item. Absence of a requirement in a follow-up message **never** triggers a removal.
  - `needs_review`: Exploratory questions, hedged/vague suggestions, unmatched removals, or prompt-injection text (`can_accept_as_confirmed: false`).
- Requires explicit human action (**Accept change**, **Keep for clarification**, or **Reject change**).

### Scope Impact Analysis (`frontend/src/utils/scopeImpact.ts`, `ScopeImpactPanel.tsx`)
- Only explicitly **accepted** changes enter Scope Impact; rejected, pending, and unresolved items are excluded.
- Accepts optional freelancer-entered inputs: project name, currency, original/additional budget, effort (`hours` or `working_days`), dependencies, notes/assumptions, and manual calendar deadlines (`YYYY-MM-DD`, `Month DD, YYYY`, or `DD Month YYYY`).
- **Deterministic math & provenance:** Calculates revised budget and revised effort totals using integer minor-unit arithmetic only when both original and additional values are provided; otherwise displays `"Not provided"`. Deadlines are never auto-calculated from effort estimates. Every metric displays its source (`Entered by freelancer`, `System-calculated (Original + Additional)`, `Manual date (entered by freelancer)`, or `Not provided`).

---

## 9. Approval and Version History

- **Change Request Revisions (`CR-v1`, `CR-v2`, ...):** Stored as append-only snapshots in `changeRequestVersions`.
- **Manual Client Approval Tracking (`approvalState` & `approvalHistory`):**
  - Allowed statuses: `draft`, `awaiting_client_approval`, `approved`, `rejected`, `revision_requested`.
  - Submitting for or recording approval requires at least one accepted scope change and a saved, up-to-date `CR-v*` revision.
  - `approved` requires a valid manual calendar date (`YYYY-MM-DD`). Generating or exporting a PDF **never** marks a document client-approved.
  - Accepting a new scope change or modifying estimates after prior approval transitions working status to `revision_requested` while preserving earlier approved events in append-only `approvalHistory` (`APR-*`).
- **Brief Version History (`v1`, `v2`, ...):** `recordMeaningfulVersion` creates project-isolated snapshots (`projectId`) with field-level diffs whenever meaningful edits occur (capped at 15 stored snapshots per active workspace). Restoring an earlier brief snapshot creates a new snapshot and leaves `changeRequestVersions` and `approvalHistory` untouched.

---

## 10. Technology Stack

| Layer | Technologies Verified in `package.json` & `requirements.txt` |
|---|---|
| **Frontend** | React `^18.3.1`, TypeScript `^5.6.3`, Vite `^5.4.11`, Tailwind CSS `^3.4.15`, `lucide-react` `^0.460.0` |
| **Backend** | Python `3.11+`, FastAPI `>=0.115.0`, Uvicorn `>=0.32.0`, Pydantic `>=2.9.0`, `pydantic-settings` `>=2.6.0`, `python-dotenv` `>=1.0.1`, `httpx` `>=0.27.2`, ReportLab `>=4.2.0` |
| **AI Provider** | Google Gemini REST API (`generativelanguage.googleapis.com/v1beta`) |
| **Persistence** | Browser `localStorage` (`briefready_active_workspace_v1`, `briefready_saved_draft_v1`) |
| **Testing** | Backend: `pytest` (`>=8.3.0`) + FastAPI `TestClient`; Frontend: `vitest` (`^2.1.8`) |
| **Deployment** | Netlify (`netlify.toml` for frontend SPA) and ASGI-compatible Python host for FastAPI backend |

---

## 11. System Architecture

```mermaid
flowchart TD
    UI["React + TypeScript SPA<br/>(Paste / Review / Brief / Scope / Impact / Traceability)"]
    LS[("Browser localStorage<br/>Autosave, Drafts, Versions, CRs, Approvals")]
    API["FastAPI Backend (backend/app/main.py)<br/>MaxBodySize + SecurityHeaders + CORS + RateLimiter"]
    AI["Gemini REST API<br/>(analyzer.py: randomized delimiter + schema + failover)"]
    Rules["Deterministic Verification Engine<br/>(evidence.py, vague_terms.py, checklist.py, clarify.py, scope_changes.py)"]
    Brief["Brief & PDF Engine<br/>(brief.py, questions.py, pdf_export.py + ReportLab)"]

    UI <-->|"Autosave & named draft recovery"| LS
    UI -->|"POST /analyze or /analyze/stream (SSE)"| API
    API -->|"Prompt + schema"| AI
    AI -->|"Candidate JSON items"| Rules
    API -->|"Original text + candidate items"| Rules
    Rules -->|"Verified findings, missing slots, questions"| Brief
    Brief -->|"AnalyzeResponse JSON / SSE events"| UI
    UI -->|"POST /clarify/evaluate & /scope/compare"| API
    UI -->|"POST /export/pdf & /export/change-request/pdf"| API
    API -->|"Server revalidation + PDF bytes"| Brief
    Brief -->|"application/pdf"| UI
```

**Actual End-to-End Data Flow:**
1. **User input:** User pastes a client message in `PastePage.tsx` (or resumes a `localStorage` draft).
2. **Backend processing:** `MaxBodySizeMiddleware`, CORS, rate limiting, and `_validate_and_normalize_input` validate the request (`<= 6,000` chars, `<= 1 MB` body by default).
3. **AI extraction:** `extract_candidate_items` calls Gemini (unless `demo_mode=true`) with randomized XML delimiters, JSON schema enforcement, and multi-model failover.
4. **Evidence verification:** `verify_and_build_findings` checks exact quotes and claim support against `original_request`, flags vague terms, catches contradictions, and evaluates missing decision slots.
5. **Clarifications:** Prioritized questions (`Q*`) are evaluated via `POST /clarify/evaluate` and `clarification.ts` before updating brief fields or deliverables.
6. **Brief preparation, scope control & persistence:** `CopyPage.tsx`, `ScopeChangesPanel.tsx`, `ScopeImpactPanel.tsx`, and `TraceabilityPanel.tsx` manage edits, follow-up comparisons, impact calculations, approvals, version snapshots, `localStorage` persistence, and server-revalidated PDF exports.

---

## 12. Project Directory Structure

```text
BriefReady/
├── LICENSE
├── netlify.toml
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── analyzer.py          # Gemini REST client, prompt boundary, retry/failover, Demo Mode
│   │   ├── brief.py             # Fixed-template Project Brief & Deliverables builder
│   │   ├── checklist.py         # 9-category slot missing-decision & completeness logic
│   │   ├── clarify.py           # Clarification answer validator & contradiction checks
│   │   ├── config.py            # Pydantic Settings & environment validation
│   │   ├── evidence.py          # Verbatim quote, claim-support, polarity & contradiction checks
│   │   ├── main.py              # FastAPI app, ASGI security middlewares, rate limit, routes
│   │   ├── pdf_export.py        # Server-side revalidation & ReportLab PDF generation
│   │   ├── questions.py         # Prioritized clarification question generator
│   │   ├── schemas.py           # Pydantic v2 request/response & export contracts
│   │   ├── scope_changes.py     # Deterministic follow-up vs. baseline comparison engine
│   │   └── vague_terms.py       # Deterministic subjective/vague wording rules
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
│       ├── test_scope_changes.py
│       └── test_security_reliability.py
└── frontend/
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── tailwind.config.ts
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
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
        │   ├── TraceabilityPanel.tsx
        │   ├── VersionHistoryPanel.tsx
        │   └── WorkspaceHeader.tsx
        ├── pages/
        │   ├── CopyPage.tsx
        │   ├── LandingPage.tsx
        │   ├── PastePage.tsx
        │   └── ReviewPage.tsx
        ├── services/
        │   ├── api.ts
        │   └── api.test.ts
        ├── types/
        │   └── analysis.ts
        └── utils/
            ├── clarification.ts
            ├── clarification.test.ts
            ├── scopeChanges.ts
            ├── scopeChanges.test.ts
            ├── scopeImpact.ts
            ├── scopeImpact.test.ts
            ├── traceability.ts
            ├── traceability.test.ts
            ├── versionHistory.ts
            └── versionHistory.test.ts
```

---

## 13. Installation Prerequisites

- **Python:** 3.11 or newer (`pip` and `venv` included)
- **Node.js & npm:** Node.js LTS (18+ required by Vite 5 / Vitest 2 dependencies) and `npm`
- **Google AI Studio API Key (optional for Demo Mode, required for live extraction):** Stored only in `backend/.env`

---

## 14. Environment Variable Configuration

### Backend (`backend/.env`)

Create `backend/.env` (never commit `.env` or real API keys). All settings are validated in `backend/app/config.py`:

| Variable | Description | Default | Constraints |
|---|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio API key (`repr=False`; never logged or returned) | `""` | Required for live `/analyze` & `/analyze/stream` |
| `GEMINI_MODEL` | Primary Gemini model name | `gemini-3.5-flash-lite` | Matches `^[a-zA-Z0-9._-]+$` |
| `MAX_REQUEST_CHARS` | Maximum client message length (characters) | `6000` | `100` to `50000` |
| `MAX_REQUEST_BODY_BYTES` | Maximum raw HTTP request body size (bytes) | `1048576` | `16384` to `10485760` |
| `LLM_TIMEOUT_SECONDS` | Per-model timeout ceiling (seconds) | `10.0` | `> 0.0` and `<= 120.0` |
| `TOTAL_ANALYSIS_BUDGET_SECONDS` | Overall backend deadline across retries/failover | `24.0` | `> 0.0` and `<= 300.0` |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins (`http://` or `https://`) | `http://localhost:5173,http://127.0.0.1:5173` | Wildcards (`*`) are ignored |
| `TRUSTED_PROXY_IPS` | Comma-separated trusted reverse-proxy IPs/CIDRs | `""` | When empty, `X-Forwarded-For` is ignored |
| `TRUSTED_PROXY_HOPS` | Verified proxy hops counted from right of `X-Forwarded-For` | `1` | `1` to `20` |

Safe `.env` template (`backend/.env`):

```env
GEMINI_API_KEY=your_google_ai_studio_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
MAX_REQUEST_CHARS=6000
MAX_REQUEST_BODY_BYTES=1048576
LLM_TIMEOUT_SECONDS=10.0
TOTAL_ANALYSIS_BUDGET_SECONDS=24.0
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
TRUSTED_PROXY_IPS=
TRUSTED_PROXY_HOPS=1
```

### Frontend (`frontend/.env`, optional)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | Backend API base URL (`http://` or `https://`) | `http://127.0.0.1:8000` |

---

## 15. Backend Setup

Run from the `backend/` directory:

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` using the template in [Section 14](#14-environment-variable-configuration) (or leave `GEMINI_API_KEY` blank if you only intend to test **Demo mode**).

---

## 16. Frontend Setup

Run from the `frontend/` directory (Windows, macOS, and Linux):

```bash
cd frontend
npm install
```

---

## 17. Running the Application Locally

Start both servers in separate terminals:

**Terminal 1 — Backend (`backend/`):**

Windows (PowerShell):

```powershell
cd backend
.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

macOS / Linux:

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

Backend URL: `http://127.0.0.1:8000` (health check: `http://127.0.0.1:8000/health`, interactive docs: `http://127.0.0.1:8000/docs`).

**Terminal 2 — Frontend (`frontend/`):**

```bash
cd frontend
npm run dev
```

Frontend URL: `http://localhost:5173`.

---

## 18. Running Automated Tests

**Backend tests (`backend/`):**

```bash
pytest -v
```

*(Activate the virtual environment first: `.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on macOS/Linux.)*

**Frontend tests (`frontend/`):**

```bash
npm run test
```

(`npm run test` executes `vitest run` across all `src/**/*.test.ts` files.)

**Historical verification baseline:** Prior runs on this codebase recorded 98 backend `pytest` tests passing, 51 frontend `Vitest` tests passing, TypeScript checks passing, and the Vite production build passing. Treat these as historical results; re-run the commands above after any local edit.

---

## 19. Production Build and Deployment

Verify TypeScript types and generate the production frontend bundle from `frontend/`:

```bash
cd frontend
npm run build
```

`npm run build` executes:
1. `tsc --noEmit -p tsconfig.json`
2. `tsc --noEmit -p tsconfig.node.json`
3. `vite build` (outputs static assets to `frontend/dist/`)

Optional local preview of the built frontend from `frontend/`:

```bash
npm run preview
```

### Deployment Configuration

- **Frontend (Netlify, verified in `netlify.toml`):**
  - Base directory: `frontend`
  - Build command: `npm run build`
  - Publish directory: `dist`
  - SPA fallback redirect: `/*` -> `/index.html` (`200`)
  - Set `VITE_API_URL` in Netlify environment variables to your deployed backend URL.
- **Backend (FastAPI ASGI):**
  - Run Uvicorn without `--reload` (for example, `uvicorn app.main:app --host 0.0.0.0 --port 8000` from `backend/`).
  - Configure `GEMINI_API_KEY`, `ALLOWED_ORIGINS` (matching your deployed frontend origin), and `TRUSTED_PROXY_IPS` / `TRUSTED_PROXY_HOPS` if running behind a reverse proxy.

---

## 20. API Overview

| Method | Endpoint | Purpose | Key Validation / Behavior |
|---|---|---|---|
| `GET` | `/` | Service metadata | Returns service status and `/health` & `/docs` pointers (not rate-limited). |
| `GET` | `/health` | Health check | Returns `status`, `llm_configured` boolean, and `max_request_chars` (not rate-limited; never exposes secrets). |
| `POST` | `/analyze` | Synchronous analysis | Extracts and verifies findings, vague terms, missing decisions, questions, brief, deliverables, and timings. |
| `POST` | `/analyze/stream` | SSE streaming analysis | Streams `progress`, `complete`, and `error` SSE events; cancels worker on client disconnect. |
| `POST` | `/clarify/evaluate` | Clarification validator | Checks answers for undecided/vague wording, invalid calendar dates, incomplete multi-part coverage, and contradictions. |
| `POST` | `/scope/compare` | Scope change detector | Compares `new_message` against `baseline_items` (`400` if baseline empty or text invalid, `413` if oversized). |
| `POST` | `/export/pdf` | Project Brief PDF | Revalidates quotes, claim support, clarifications, brief provenance, and 9-category counts; returns `application/pdf`. |
| `POST` | `/export/change-request/pdf` | Change Request PDF | Validates exact `[start, end]` source offsets, manual calendar deadlines, provenance, and `approval_date`; returns `application/pdf`. |

---

## 21. Security and Data Handling

- **Raw payload & field bounds:** `MaxBodySizeMiddleware` enforces `MAX_REQUEST_BODY_BYTES` (default `1 MB`) before JSON parsing (`413` on overflow, `400` on invalid `Content-Length`). Pydantic schemas enforce length, list-count, and `allow_inf_nan=False` numeric bounds.
- **Security headers & CORS:** `SecurityHeadersMiddleware` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-XSS-Protection: 0`, and `Cache-Control: no-store` (preserving `no-cache` on SSE). CORS rejects wildcards (`*`), sets `allow_credentials=False`, limits methods to `GET`/`POST`, and exposes `Content-Disposition`.
- **Rate limiting & proxy safety:** Enforces `30` requests per `60` seconds per client IP across the 6 `POST` endpoints, returning `Retry-After` headers, using a thread lock, and pruning stale IP entries (`_MAX_TRACKED_IPS = 1024`). `X-Forwarded-For` is ignored unless the direct peer matches `TRUSTED_PROXY_IPS`.
- **Secret & error hygiene:** `gemini_api_key` uses `repr=False`, is sent only in the `x-goog-api-key` header, and is excluded from `/health`, logs, and errors. Unhandled exceptions return generic `500` JSON without stack traces, and `422` validation responses strip raw `"input"` echoes.
- **PDF safety:** PDFs are generated in memory via `BytesIO` (no disk temp files), XML control characters are stripped, extreme tokens are wrapped, and long sections paginate cleanly across rows.
- **Data storage:** No server database or user accounts exist. Live analysis sends pasted text to the configured Gemini endpoint; workspace state, drafts, and histories remain in browser `localStorage`.

---

## 22. Known Limitations

- **English-first NLP rules:** Deterministic vague-term, polarity, date, and scope-comparison rules are written for English phrasing.
- **Human review required:** AI extraction and deterministic safeguards can still miss domain context and do not guarantee zero errors.
- **Non-binding approvals:** Manual approval tracking records freelancer-entered status and dates only—there are no electronic signatures, email dispatch, or legally binding contracts.
- **Browser-local persistence:** `localStorage` data is tied to the current browser and device; clearing site storage deletes saved drafts and history unless exported.
- **Process-local rate limiting:** In-memory rate limiting applies per backend process/instance rather than globally across multiple serverless workers.

---

## 23. Troubleshooting

- **`No GEMINI_API_KEY is configured` (HTTP 503):** Add a valid `GEMINI_API_KEY` to `backend/.env` and restart Uvicorn, or click **Demo mode** in the UI to test without a key.
- **`Cannot reach the BriefReady backend server`:** Confirm Uvicorn is running on `http://127.0.0.1:8000`, verify `VITE_API_URL` in `frontend/.env` (if set), and check `ALLOWED_ORIGINS` in `backend/.env` includes your frontend origin (e.g., `http://localhost:5173`).
- **HTTP 413 (`Request is too long` / `maximum allowed size`):** Client messages default to `6,000` characters (`MAX_REQUEST_CHARS`) and raw HTTP bodies to `1 MB` (`MAX_REQUEST_BODY_BYTES`). Shorten the message or adjust limits in `backend/.env`.
- **HTTP 429 (`Too many requests`):** Wait up to 60 seconds (`Retry-After` header) before retrying. Behind a reverse proxy, configure `TRUSTED_PROXY_IPS` and `TRUSTED_PROXY_HOPS` so all users do not share a single proxy IP bucket.
- **PDF export returns HTTP 422:** Check that all `accepted_changes` match their exact source offsets, manual deadlines use a valid calendar date (`May 10, 2027` or `2027-05-10`), and `Approved` status includes a valid `YYYY-MM-DD` decision date.
- **PowerShell script execution error activating `.venv`:** Run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in the PowerShell session before `.venv\Scripts\Activate.ps1`.

---

## 24. Future Improvements

- Optional user accounts and server-side/cloud persistence to sync projects across devices.
- Shared distributed rate limiting (e.g., Redis-backed) for multi-instance production deployments.
- Multi-language support for deterministic vague-term, polarity, and scope-comparison rules.
- Optional direct client review links or verifiable approval workflows.

---

## 25. Contributing

1. Fork or branch from `main`.
2. Keep changes focused and preserve deterministic verification and `"To be confirmed"` / `"Not provided"` safeguards.
3. Run both backend (`pytest -v` in `backend/`) and frontend (`npm run test` and `npm run build` in `frontend/`) checks before opening a pull request.
4. Never commit `.env` files, API keys, or local build artifacts.

---

## 26. License

This project is licensed under the MIT License (`Copyright (c) 2026 Julsi Patel`) — see [LICENSE](LICENSE) for details.