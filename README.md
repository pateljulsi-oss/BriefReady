# BriefReady

**Live Web App:** [https://briefready-web.netlify.app/](https://briefready-web.netlify.app/)  
**GitHub Repository:** [https://github.com/pateljulsi-oss/BriefReady](https://github.com/pateljulsi-oss/BriefReady)  
**Backend API (Vercel):** `https://brief-ready-six.vercel.app`

BriefReady is an evidence-driven project scope clarification platform for freelancers and small development teams. It turns vague client messages into structured, editable project briefs by separating **Confirmed** requirements from **Unclear** wording and **Missing** decisions—backed word-for-word by the client's original request.

> **Core Principle:** *The system may extract and flag, but it must never decide on the client's behalf.*

---

## Problem & Purpose

Client project requests sent via chat or email often omit pages, core workflow rules, content ownership, constraints, deadlines, and acceptance criteria. General-purpose AI chatbots often smooth over these gaps with plausible guesses, causing scope misunderstandings before work begins.

BriefReady preserves uncertainty instead of hiding it:
- Every **Confirmed** and **Unclear** item must pass verbatim substring verification against the unmodified client message.
- Every Confirmed item must also pass deterministic **claim-support verification** so an existing phrase (such as `"order online"`) cannot justify an unstated claim (such as `"Stripe payment gateway"`).
- Unresolved fields in the final brief remain explicitly marked **`To be confirmed`**.

---

## Key Features

- **Three-Step Editorial Workflow (`Paste` → `Review` → `Copy`):** Structured React + TypeScript interface with a connected progress rail and sub-navigation (`Findings`, `Questions`, `Brief & checklist`).
- **Gemini AI Extraction + Multi-Layer Python Safeguards:**
  - Uses Google Gemini (`generateContent` with `responseSchema`) inside randomized per-request `<client_request_{hex}>` delimiters to isolate untrusted user text against prompt injection.
  - Coordinated `24s` backend budget across fast free-tier Gemini models (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-4-hydrogen`) with a `30s` frontend `AbortController` guard and SSE disconnect cancellation.
  - Never silently falls back to fake data on API failure; explicit **Demo mode** is available separately for testing the built-in sample without an API key.
- **Verbatim Quote + Semantic Claim-Support Verification:** Computes exact `[start, end]` offsets directly on the raw `original_request` (preserving whitespace and blank lines) and downgrades unsupported, hedged, or prompt-injection items to `Unclear` with visible warnings.
- **Deterministic Vague-Term Scanner:** Independently detects subjective wording (`modern`, `simple`, `clean`, `ASAP`, `soon`, `quickly`, `fast`, `user-friendly`, `professional`, `cheap`, `secure`, `scalable`, `a few`, etc.).
- **9-Category Slot-Based Missing-Decision Checklist:** Evaluates independent slots across `Project type`, `Pages`, `Features` (including independent booking/ordering sub-decisions for payment, scheduling/fulfillment, confirmations, and cancellations while ignoring `"in order to"`), `Content` (copy authoring, media specs, delivery date), `Design direction`, `Deadline`, `Constraints` (budget, platform, tech, security, performance), `Responsibilities`, and `Definition of done`.
- **Clarification Question States (`Awaiting answer` / `Unresolved note` / `Needs clarification` / `Decision confirmed`):** Blocks undecided or ambiguous client replies (`"We haven't decided yet"`, `"ASAP"`, `"ok"`) from prematurely confirming findings or entering the Confirmed brief.
- **Editable Brief, Synced Deliverables & Export:** Generates a fixed-template project brief (`To be confirmed` for unresolved fields), tracks deliverables completion progress without auto-completing items, exports `.md` and `.txt` files, copies formatted text, and supports local browser draft saving (`localStorage`) with unsaved-changes confirmation.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS 3, `lucide-react` (hosted on **Netlify**)
- **Backend:** Python, FastAPI, Pydantic v2, `pydantic-settings`, `httpx`, `python-dotenv`, `uvicorn` (hosted on **Vercel Hobby** with Fluid Compute)
- **AI:** Google Gemini REST API (`generateContent`, JSON `responseSchema`, `thinkingConfig`)
- **Testing:** `pytest` (backend + 7-domain evaluation suite), `vitest` (frontend clarification state tests)
- **Storage & Auth:** Stateless by design (no database, no accounts; optional client-side drafts in `localStorage`)

---

## Project Structure

```text
briefready/
├── .gitignore
├── LICENSE                    # MIT License
├── netlify.toml               # Netlify base=frontend, build=npm run build, publish=dist, SPA fallback
├── README.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── analyzer.py        # Gemini REST client, randomized delimiters, budget & model fallback, Demo Mode
│   │   ├── brief.py           # Fixed-template brief & confirmed-only deliverables builder
│   │   ├── checklist.py       # Slot-based missing decisions & 9-category completeness calculator
│   │   ├── config.py          # Pydantic settings loader (reads backend/.env)
│   │   ├── evidence.py        # Quote verification, raw offsets, semantic claim-support & downgrade rules
│   │   ├── main.py            # FastAPI app, CORS, rate limit, /health, /analyze, /analyze/stream (SSE)
│   │   ├── questions.py       # Prioritized clarification question generator
│   │   ├── schemas.py         # Pydantic request, extraction, response & timing models
│   │   └── vague_terms.py     # Deterministic word-boundary vague-term scanner
│   └── tests/
│       ├── __init__.py
│       ├── conftest.py
│       ├── evaluation_dataset.json     # 7-domain structured evaluation cases + adversarial claims
│       ├── test_analyzer.py            # API, SSE cancellation, prompt injection & timeout budget tests
│       ├── test_brief.py               # Brief template & deliverables tests
│       ├── test_evaluation_domains.py  # Multi-domain extraction, recall, stability & brief tests
│       ├── test_evidence.py            # Quote matching, raw offsets & claim-support tests
│       └── test_questions.py           # Slot checklist & independent workflow tests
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
        │   ├── AnalysisSubBar.tsx
        │   └── HeaderStepper.tsx
        ├── pages/
        │   ├── CopyPage.tsx
        │   ├── PastePage.tsx
        │   └── ReviewPage.tsx
        ├── services/
        │   └── api.ts
        ├── types/
        │   └── analysis.ts
        └── utils/
            ├── clarification.ts        # Deterministic answer state & brief sync logic
            └── clarification.test.ts   # Vitest regression tests
```

---

## Local Setup & Running

### Prerequisites
- Python 3.11+
- Node.js (LTS) & npm
- A Google AI Studio API key (`GEMINI_API_KEY`) for Live AI mode

### 1. Backend (`backend/`)
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env      # macOS/Linux: cp .env.example .env
# Add GEMINI_API_KEY inside backend/.env
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (`frontend/`)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/.env`)
```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
MAX_REQUEST_CHARS=6000
LLM_TIMEOUT_SECONDS=10
TOTAL_ANALYSIS_BUDGET_SECONDS=24
ALLOWED_ORIGINS=https://briefready-web.netlify.app,http://localhost:5173,http://127.0.0.1:5173
```

### Frontend (`frontend/.env` — optional locally, set in Netlify for production)
```dotenv
VITE_API_URL=https://brief-ready-six.vercel.app
```

---

## API Endpoints

- **`GET /health`** — Returns backend status and `llm_configured` boolean without exposing secrets.
- **`POST /analyze`** — Validates input (`400`/`413`), runs Gemini extraction (or explicit `demo_mode`), applies Python quote + claim-support verification and deterministic checklist/brief rules, and returns `AnalyzeResponse` with `timings`.
- **`POST /analyze/stream`** — Streams SSE `progress`, `complete`, and `error` events and cancels background model tasks on client disconnect.

---

## Testing

### Backend (`pytest`)
```powershell
cd backend
pytest -v
```
Includes unit, integration, SSE cancellation, prompt-injection isolation, and 7-domain evaluation tests (`test_evaluation_domains.py`).

### Frontend (`vitest` & production build)
```powershell
cd frontend
npm test
npm run build
```

---

## Known Limitations

- **English-first:** Prompts, vague-term rules, and claim-support synonyms target English requests.
- **Live AI availability:** Free-tier Gemini models have per-project RPM/RPD limits and occasional `503` capacity spikes; **Demo mode** remains available for offline sample demonstrations.
- **No cloud persistence:** Browser drafts (`localStorage`) stay on one local browser.
- **Human review required:** Outputs are drafts (`Draft – review before use`); semantic claim-support rules catch ungrounded specifics deterministically, not arbitrary domain nuances.

---

## Team & License

- **Team Contributions:** *(Update with actual member names and verified tasks from your repository history before Round 2 submission.)*
- **License:** Licensed under the [MIT License](./LICENSE).
```

---

# STAGE 4 — FULL VALIDATION

Save all 4 files (`Ctrl + S`), then run the complete validation suite across both Backend and Frontend in PowerShell:

### 1. Backend full test suite (inside `C:\dev\briefready\backend`, with `(.venv)` active):
```powershell
cd C:\dev\briefready\backend
pytest -v
```

### 2. Frontend tests, TypeScript check & production build (inside `C:\dev\briefready\frontend`):
```powershell
cd C:\dev\briefready\frontend
npm test
npx tsc --noEmit
npm run build
```
*(Wait: remember earlier `npx tsc` had an issue when outside `frontend`—running `npm run build` already runs `tsc -b && vite build`, or `.\node_modules\.bin\tsc --noEmit` inside `C:\dev\briefready\frontend` runs TypeScript directly! Let's run `npm test` and `npm run build` cleanly!)*

**Paste the full `pytest -v`, `npm test`, and `npm run build` outputs here.** Once we inspect your actual verified test results, I will complete **STAGE 5 — FINAL JUDGE REVIEW** (plus a practical plan for collecting real user feedback for Round 2)!

