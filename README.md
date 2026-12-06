
# BriefReady

BriefReady is a web application that turns vague or incomplete client project requests into evidence-based, editable project briefs. It separates **Confirmed** requirements from **Unclear** wording and **Missing** decisions, enforces verbatim quote verification in Python, and generates prioritized clarification questions and deliverables checklists without inventing unstated requirements.

---

## Problem & Purpose

Freelancers and small development teams frequently receive informal project requests by email or chat that omit scope, pages, workflows, deadlines, and acceptance criteria. General-purpose chatbots often fill those gaps with plausible guesses, creating false expectations before work starts.

BriefReady is built around one core rule: **the system may extract and flag, but it may never decide on the client's behalf.**

- Every **Confirmed** and **Unclear** item must link to a verbatim quote verified against the original text in Python.
- Unresolved fields in the final brief explicitly print **`To be confirmed`**.
- Nothing is treated as agreed until the client's words—or a developer-recorded clarification answer—explicitly confirm it.

---

## Key Features

- **Three-Step Editorial Workflow (`Paste` → `Review` → `Copy`):** Structured React workspace with a connected step tracker and sub-navigation (`Findings`, `Questions`, `Brief & checklist`).
- **Live Gemini AI Extraction + Python Verification:** Uses Google Gemini structured JSON output (`responseSchema`) paired with deterministic Pydantic validation, automatic schema-retry on invalid JSON, and automatic fallback across free-tier Gemini models on `404`/`429`/`503` responses.
- **Verbatim Quote Verification & Character Offsets:** Checks every extracted quote against the normalized request text, computes exact `[start, end]` character offsets for interactive source-text highlighting, downgrades unverified `Confirmed` items to `Unclear` with a warning, and drops unverified `Unclear` items.
- **Deterministic Vague-Term Scanner:** Independently flags subjective or ambiguous terms (such as `modern`, `simple`, `clean`, `ASAP`, `soon`, `quickly`, `fast`, `user-friendly`, `professional`, `intuitive`, `a few`) using word-boundary regex rules.
- **Fixed 8-Category Decision Checklist:** Deterministically identifies **Missing** decisions across `Project type`, `Pages`, `Features`, `Content`, `Design direction`, `Deadline`, `Responsibilities`, and `Definition of done`, plus conditional workflow checks (for example, flagging online booking/ordering without assuming payment rules).
- **Clarification Questions Workflow:** Generates prioritized (`High`, `Medium`, `Low`) questions from unresolved findings; supports editing, adding, deleting, copying, answering, marking resolved, and reopening questions—automatically syncing approved answers into findings, category completeness, deliverables, and the final brief.
- **Template-Built Editable Brief & Deliverables Checklist:** Renders a 12-field brief from a fixed Python template (`Project overview`, `Confirmed requirements`, `Confirmed features`, `Pages or screens`, `Deliverables`, `Client responsibilities`, `Developer responsibilities`, `Deadline and constraints`, `Unresolved decisions`, `Definition of done`, `Design direction`, `Content & assets`), tracks deliverables completion progress, and clearly labels `"From client"`, `"Via Q#"`, `"Edited by you"`, and `"To be confirmed"`.
- **Export & Browser Draft Saving:** Copy brief, questions, or checklist to clipboard; download the brief as `.md` or `.txt`; optionally save/resume a draft locally in browser `localStorage` (`briefready_saved_draft_v1`) with an unsaved-changes confirmation dialog before starting a new request.
- **Live Progress Streaming & Demo Mode:** Streams real-time analysis stages over Server-Sent Events (`POST /analyze/stream`) with timeout and cancellation support, and includes an explicit **Demo mode** for previewing the built-in sample request without an API key.

---

## Technology Stack

### Frontend
- **React 18** & **TypeScript**
- **Vite** (dev server on port `5173`)
- **Tailwind CSS 3** & **PostCSS**
- **lucide-react** (icons)

### Backend
- **Python** & **FastAPI**
- **Uvicorn** (ASGI server on port `8000`)
- **Pydantic v2** & **pydantic-settings**
- **httpx** (persistent async connection pool for Gemini REST API calls)
- **python-dotenv**

### AI & Testing
- **Google Gemini API** (`generateContent` REST endpoint with `responseMimeType: "application/json"` and `responseSchema`)
- **pytest** (backend test suite)

### Storage & Authentication
- **Stateless by design:** No database, no migrations, and no user authentication.
- Optional draft persistence uses browser `localStorage` on the client machine only.

---

## Project Structure

```text
briefready/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── analyzer.py        # Text normalization, Gemini REST client, model fallbacks, Demo Mode
│   │   ├── brief.py           # Fixed-template project brief & deliverables checklist builder
│   │   ├── checklist.py       # 8-category missing-decision detector & completeness calculator
│   │   ├── config.py          # Pydantic settings loader (reads backend/.env)
│   │   ├── evidence.py        # Verbatim quote verification, offsets & downgrade rules
│   │   ├── main.py            # FastAPI app, CORS, rate limit, /health, /analyze, /analyze/stream
│   │   ├── questions.py       # Deterministic prioritized clarification question generator
│   │   ├── schemas.py         # Pydantic request, LLM extraction, response & timing schemas
│   │   └── vague_terms.py     # Word-boundary regex scanner for vague/ambiguous terms
│   └── tests/
│       ├── __init__.py
│       ├── conftest.py
│       ├── test_analyzer.py   # API routes, validation, Demo Mode, error/retry & mock LLM tests
│       ├── test_brief.py      # Brief template & confirmed-only deliverables tests
│       ├── test_evidence.py   # Quote verification, offset & downgrade rule tests
│       └── test_questions.py  # Missing checklist, completeness & question priority tests
└── frontend/
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.ts
    ├── tsconfig.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx            # Workflow state, question/brief/deliverables sync & localStorage drafts
        ├── index.css
        ├── main.tsx
        ├── vite-env.d.ts
        ├── components/
        │   ├── AnalysisSubBar.tsx
        │   └── HeaderStepper.tsx
        ├── pages/
        │   ├── CopyPage.tsx
        │   ├── PastePage.tsx
        │   └── ReviewPage.tsx
        ├── services/
        │   └── api.ts         # REST & SSE streaming client with AbortController timeout
        └── types/
            └── analysis.ts
```

---

## Prerequisites

- **Python** 3.11 or newer
- **Node.js** (LTS) and **npm**
- A **Google AI Studio (Gemini) API key** for Live AI analysis (optional if you only want to test **Demo mode**)

---

## Installation & Setup

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd briefready
```

### 2. Backend setup

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

### 3. Frontend setup

Open a second terminal from the repository root (`briefready/`):

```bash
cd frontend
npm install
```

---

## Environment Variables

### Backend (`backend/.env`)

Create `backend/.env` from `backend/.env.example`. Never commit `backend/.env` to version control.

```dotenv
# Google AI Studio (Gemini) API key.
# Required for Live AI analysis; leave blank if testing Demo mode only.
GEMINI_API_KEY=

# Primary Gemini model used for structured JSON extraction
GEMINI_MODEL=gemini-3.5-flash-lite

# Request limits and per-model timeout (seconds)
MAX_REQUEST_CHARS=6000
LLM_TIMEOUT_SECONDS=20

# Comma-separated list of allowed frontend origins
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

### Frontend (Optional)

By default, `frontend/src/services/api.ts` sends requests to `http://127.0.0.1:8000`. To point to a different backend URL, define `VITE_API_URL` in `frontend/.env`:

```dotenv
VITE_API_URL=http://127.0.0.1:8000
```

---

## Running Locally

Run the backend and frontend in two separate terminals.

### Terminal 1: Start the FastAPI Backend

Inside `backend/` with `.venv` activated:

```bash
uvicorn app.main:app --reload --port 8000
```

- Backend API: `http://127.0.0.1:8000`
- Health check: `http://127.0.0.1:8000/health`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`

### Terminal 2: Start the React Frontend

Inside `frontend/`:

```bash
npm run dev
```

- Frontend URL: `http://localhost:5173`

---

## Database Setup

Not applicable. BriefReady is intentionally **stateless** and uses no database or migration tool. Requests are processed in memory, and optional saved drafts are stored only in the user's browser via `localStorage`.

---

## API Documentation

### `GET /health`

Verifies that the backend server is running and reports whether a Gemini API key is configured without exposing the key.

**Example response:**
```json
{
  "status": "ok",
  "service": "briefready-backend",
  "llm_configured": true,
  "max_request_chars": 6000
}
```

### `POST /analyze`

Analyzes a client request and returns verified findings, vague terms, missing decisions, prioritized clarification questions, template-built brief fields, deliverables checklist, completeness metrics, and stage timings.

**Request body:**
```json
{
  "request": "Hi, I need a modern website for my consulting business. It should show our services and let clients book consultations online.",
  "demo_mode": false
}
```

**Error status codes:**
- `400` — Empty or under-5-character request
- `413` — Request exceeds `MAX_REQUEST_CHARS` (default `6000`)
- `429` — In-memory IP rate limit exceeded (`30` requests per `60` seconds)
- `502` / `503` / `504` — Missing `GEMINI_API_KEY`, invalid model output after retry, upstream API error, or timeout

### `POST /analyze/stream`

Accepts the same JSON payload as `POST /analyze` and returns a `text/event-stream` (SSE) stream emitting:
- `{"type": "progress", "stage": "...", "message": "..."}` during normalization, Gemini extraction, and quote verification
- `{"type": "complete", "result": { ...AnalyzeResponse }}` upon verification
- `{"type": "error", "status": 502, "detail": "..."}` if analysis fails

---

## Build & Testing

### Backend Tests (`pytest`)

Inside `backend/` with `.venv` activated:

```bash
pytest -v
```

Test modules cover quote verification and downgrade rules (`test_evidence.py`), missing-decision checklist and question priority (`test_questions.py`), fixed-template brief and deliverables generation (`test_brief.py`), and API endpoints, Demo Mode, and mocked LLM error handling (`test_analyzer.py`).

### Frontend Type-Check & Production Build

Inside `frontend/`:

```bash
npm run build
```

This runs `tsc -b && vite build` and outputs the production bundle to `frontend/dist/`.

---

## Deployment Notes

No deployment configuration (such as `Dockerfile`, `render.yaml`, or `vercel.json`) is currently included in this repository. To deploy:

1. Host `frontend/` as a static site (build command: `npm run build`, output directory: `dist`) and set `VITE_API_URL` to your deployed backend URL.
2. Host `backend/` as a Python ASGI service running `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, with `GEMINI_API_KEY`, `GEMINI_MODEL`, and `ALLOWED_ORIGINS` (set to your deployed frontend origin) configured as server environment variables.

---

## Limitations & Scope

- **English-first:** Prompts and deterministic vague-term rules target English project requests.
- **No multi-user sync:** Browser draft saving (`localStorage`) is local to one browser on one device.
- **Draft output:** BriefReady flags potential gaps and verifies verbatim quotes, but all outputs are drafts intended for human review before client sign-off.

---

## Contributing & License

Contributions, bug reports, and test cases for additional vague-term patterns are welcome via pull requests.

**License:** No `LICENSE` file is currently included in this repository. *(Add a `LICENSE` file—such as MIT—before publishing if you intend for others to reuse the code.)*
```

---

## Summary of Changes & Pre-GitHub Checklist

### What Changed in `README.md`
- Replaced the brief Stage 10 placeholder with full documentation derived strictly from your actual backend (`schemas.py`, `analyzer.py`, `evidence.py`, `vague_terms.py`, `checklist.py`, `questions.py`, `brief.py`, `main.py`, `config.py`, `tests/`) and frontend (`App.tsx`, `PastePage.tsx`, `ReviewPage.tsx`, `CopyPage.tsx`, `api.ts`, `package.json`).
- Documented both `POST /analyze` and `POST /analyze/stream`, exact environment variable names from `.env.example`, accurate project structure, stateless/localStorage architecture, and build/test commands (`pytest -v`, `npm run build`).
- Avoided fake badges, unverified metrics, invented deployment configs, or exposed secrets.

### Verify Before Pushing to GitHub
1. **Check `.gitignore` is working:** Run `git status` after `git init` and confirm **`backend/.env`**, **`backend/.venv/`**, and **`frontend/node_modules/`** do **not** show up as untracked files.
2. **Screenshots (optional):** Your repo does not currently contain image files—if you want screenshots rendered inside `README.md`, save screenshots into a `docs/` folder (for example `docs/paste.png`, `docs/review.png`, `docs/brief.png`) and add a **Screenshots** section linking to them.
3. **Clone URL & License:** Replace `<your-repository-url>` once you create your GitHub repo, and decide whether to add a `LICENSE` file (e.g., MIT) via GitHub's **"Add file → Create new file → LICENSE"** template.
4. **Re-run checks locally** right before committing:
   - `cd backend && pytest -v`
   - `cd frontend && npm run build`