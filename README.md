# PathfinderAI — Personalized Learning & Academic Planning Engine

An evidence-first academic planning platform built around the closed learning loop:

**Assess → Personalise → Learn → Practise → Adapt → Demonstrate Mastery**

PathfinderAI pairs a **FastAPI + PostgreSQL (`pgvector`)** backend (`49 paths / 54 operations`) with a **Next.js 15 + TypeScript** frontend designed around **Academic Cartography** — calm, transparent, and honest about what is verified vs. self-declared vs. unassessed.

---

## Core Principles

- **Course completion is not mastery:** Completed courses satisfy prerequisites, but mastery scores come only from weighted evidence (diagnostics, practice, assessments).
- **Evidence provenance everywhere:** Every skill distinguishes verified evidence (reliability weight `≥ 0.6`) from self-declared input (`0.3`) and unassessed states (`—`).
- **Effort ≠ mastery:** Logging study time tracks activity effort only and never fabricates or alters mastery scores.
- **Deterministic rule validation:** Roadmaps are validated server-side against prerequisites (`AND`/`OR`), semester offerings, Minor CGPA threshold, credit caps, online credit caps, and excluded course pairs.
- **Explicit, versioned adaptations:** Signals and subsequent regenerations create `proposed` versions with backend-computed diffs (`added`, `removed`, `modified`) before a student accepts them.
- **Zero fabricated metrics:** No fake streaks, XP rings, or live uptime claims when a backend or LLM key is unconfigured.

---

## Architecture Overview

```mermaid
flowchart LR
    Browser["Next.js 15 Frontend (localhost:3000)"]
    API["FastAPI Backend (localhost:8000)"]
    DB["PostgreSQL + pgvector"]
    LLM["LiteLLM Provider (Optional / Fallback)"]

    Browser -->|"JWT Bearer + JSON"| API
    API --> DB
    API -.->|"Plan Gen, Chat, RAG, Admin Gen"| LLM
```

---

## Tech Stack

### Backend (`backend/`)
- **Framework:** FastAPI `0.115`, Uvicorn, Pydantic `2.9`
- **Database & Migrations:** PostgreSQL, SQLAlchemy `2.0`, Alembic, `pgvector` (SQLite supported for automated tests)
- **AI & RAG:** LiteLLM `1.48` (configurable model/embedding provider), cosine similarity vector search with keyword fallback
- **Security:** Argon2 password hashing (`pwdlib[argon2]`), JWT access/refresh tokens (`PyJWT`) with SHA-256 hashed rotating refresh tokens, `slowapi` rate limiting

### Frontend (`frontend/`)
- **Framework:** Next.js `15.5` (App Router), React `19`, TypeScript (strict)
- **Styling & UI:** Tailwind CSS v4, Radix UI primitives, Lucide React, Inter & JetBrains Mono
- **Themes:** Dark-first **Obsidian** (`#0A0A0B`, sage `#6EE7B7`, AI terracotta `#E29578`) + **Light Companion** (`#F6F5F2`, green `#1E6B52`)
- **State & Validation:** TanStack Query v5, React Context (auth), React Hook Form + Zod
- **Data Viz & Markdown:** Recharts, `react-markdown` + `remark-gfm` (sanitized, no raw HTML)
- **Testing:** Vitest + Testing Library (`jsdom`), ESLint, `tsc --noEmit`

---

## Repository Structure

```text
PathfinderAI/
├── backend/
│   ├── alembic/                 # Schema migrations (0001_learning_platform.py)
│   ├── app/
│   │   ├── api/                 # 12 FastAPI routers (49 paths / 54 ops)
│   │   ├── core/                # Config, database, auth deps, security, rate limiter
│   │   ├── models/              # SQLAlchemy models & Pydantic request/response schemas
│   │   └── services/            # Deterministic engine, RAG, LLM, mastery, adaptation, etc.
│   ├── data/                    # Seed JSONs (courses, skills, rules, resources, banks)
│   ├── tests/                   # 41 pytest tests (SQLite in-memory)
│   └── requirements.txt
├── frontend/
│   ├── docs/
│   │   ├── api-contract.md      # Verified live OpenAPI audit & endpoint-to-screen matrix
│   │   └── implementation-log.md# Phase 0–6 engineering reports
│   ├── src/
│   │   ├── app/                 # App Router pages (public, auth, onboarding, app, admin)
│   │   ├── components/          # UI primitives, layout shell, shared & feature components
│   │   ├── lib/                 # Typed fetch client, token store, query keys, Zod schemas, utils
│   │   └── types/               # TypeScript interfaces matching backend responses
│   ├── .env.example
│   └── README.md
└── docs/
    ├── API.md                   # Backend API documentation
    ├── CODEBASE_EXPLANATION.md  # Detailed backend walkthrough
    └── schema.md                # Database schema reference
```

---

## Local Setup & Run Instructions

### Prerequisites
- **Python 3.11+** and **PostgreSQL** with `pgvector` extension enabled
- **Node.js 20+** and **npm** (verified on Node `v24.18.0`, npm `11.16.0`)

### 1. Start the Backend (`http://localhost:8000`)

```powershell
cd backend
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit backend/.env with DATABASE_URL, SECRET_KEY (>=32 chars), and optional LLM_API_KEY
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs: `http://localhost:8000/docs`  
Health endpoint: `http://localhost:8000/api/health`

#### Backend Environment Variables (`backend/.env.example`)
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (with `pgvector`) |
| `SECRET_KEY` | JWT signing secret (`≥ 32` chars required in `production`) |
| `LLM_MODEL` / `LLM_API_KEY` / `LLM_API_BASE` | LiteLLM provider configuration (optional — non-AI flows work without it) |
| `EMBEDDING_MODEL` | Embedding model for RAG indexing |
| `ACCESS_TOKEN_EXPIRE_MINUTES` / `REFRESH_TOKEN_EXPIRE_DAYS` | Token lifetimes (defaults: `30` min / `7` days) |
| `FRONTEND_URL` / `ALLOWED_ORIGINS` | Explicit CORS origins (default: `http://localhost:3000`, no `*` in prod) |
| `ENVIRONMENT` | `development` or `production` |

### 2. Start the Frontend (`http://localhost:3000`)

```powershell
cd frontend
Copy-Item .env.example .env.local
# Default NEXT_PUBLIC_API_URL=http://localhost:8000
npm install
npm run dev
```

### 3. Creating an Admin Account (Optional)
The backend seed loader creates **no** rows in `users`. To access `/admin/*`:
1. Register a user at `http://localhost:3000/register`.
2. Update that user's `role` column to `'admin'` in PostgreSQL.
3. Sign out and sign back in.

---

## Application Routes

### Public & Authentication
- `/` — Landing page, learning loop overview, trust pillars, live catalog preview, health badge
- `/courses` & `/courses/[courseCode]` — Public course catalog with search/filters/sorting/pagination (adds eligibility overlay when signed in)
- `/resources` & `/resources/[resourceId]` — Public resource catalog (adds RAG recommendations & activity tracking when signed in)
- `/login` & `/register` — Auth forms with Zod validation, password strength meter, and rate-limit cooldown
- `/onboarding` — 4-step profile wizard (`string[]` completed courses, `self_declared (0.3)` skill estimates)

### Student Workspace (`role === "student"` with linked `student_id`)
- `/dashboard` — Real DB-aggregated KPIs, proposed plan alerts, next actions, proficiency chart, roadmap snapshot, recent activity
- `/diagnostic` & `/diagnostic/[attemptId]` — Explicit-start server-graded MCQ diagnostics, tab-scoped draft, keyboard shortcuts (`1–4`), post-submit review
- `/practice` & `/practice/[exerciseId]` — Gap-prioritized MCQ & objective practice (no code execution), server-returned `evidence_weight`, history tab
- `/mastery` & `/mastery/[skillId]` — Server calibration legend, radar chart, completed-course separation, snapshot progression line chart, raw evidence ledger
- `/plan` — History-first versioned roadmap viewer, rule validation panel, diff comparator, accept/reject dialogs, signal adaptation modal
- `/chat` — Multi-session AI Learning Buddy (non-streaming JSON, safe Markdown, `503` draft preservation & retry, session deletion)
- `/profile` — Academic profile editor with opt-in `replan`, feedback submission/history, theme toggle, single-device vs. all-devices logout

### Admin Console (`role === "admin"`)
- `/admin` — System health & typed-`RESET` seed data reset
- `/admin/diagnostics` — Diagnostic question bank (answer keys, edit, active toggle, AI generation)
- `/admin/practice` — Practice exercise bank (expected answers, edit, active toggle, AI generation)
- `/admin/students` — Exact `student_id` lookup, proficiencies/gaps, profile update (`replan` defaults `false`)

---

## Authentication & Security Model

- **Backend-enforced authorization:** All `/api/students/{student_id}/*` and `/api/chat/{student_id}/*` routes verify ownership (`403` anti-enumeration for non-admins); `/api/admin/*` requires `role === "admin"`.
- **Token storage (Option A):** Access token lives strictly in JS memory; rotating refresh token lives in tab-scoped `sessionStorage` and refreshes single-flight on concurrent `401` responses.
- **Session cleanup:** Logout (single-device or all-devices), session expiry, and account switching clear tokens, diagnostic drafts, and TanStack Query caches.
- **XSS & link hygiene:** Zero `dangerouslySetInnerHTML`, zero `rehype-raw` in Markdown rendering, and external links restricted to `http:` / `https:` with `rel="noopener noreferrer"`.
- **Admin isolation:** Admin API endpoints and answer keys are imported exclusively inside admin routes/components.

---

## Testing & Verification

### Backend
```powershell
cd backend
python -m pytest -q
```
Last verified baseline: **`41 passed`** (SQLite in-memory; Pydantic `ReadOnly` warnings from third-party `litellm`).

### Frontend
```powershell
cd frontend
npm run typecheck
npm run lint
npm run test
npm run build
```
Last verified baseline:
- `typecheck` (`tsc --noEmit`): **0 errors**
- `lint` (`eslint src`): **0 errors, 0 warnings**
- `test` (`vitest run`): **15 test files passed, 49 tests passed** (includes auth single-flight refresh, error normalization, schemas, invalidation isolation, safe Markdown, `503`/`429` handling, typed `RESET` gate, and mocked E2E learning-loop contract test)
- `build` (`next build`): **Next.js 15.5.31, all 23 routes compiled**

---

## Seed Data Summary (`backend/data/`)
- **7 skills:** `prog_fund`, `discrete_math`, `dsa`, `databases`, `os`, `linear_alg`, `ml_basics`
- **6 courses:** `CS101`, `MA201`, `CS201`, `CS301`, `CS302`, `CS401` (all `Offline`; none mapped to `linear_alg`)
- **4 learning resources:** covers `dsa`, `databases`, `discrete_math`
- **3 academic rules:** `max_credits_per_sem: 24`, `min_cgpa_minor: 7.5`, `max_online_credits: 6`
- **21 diagnostic MCQs** & **14 practice exercises** (`mcq` / `objective`)
- **1 sample student profile:** `S1024` (unlinked)

---

## Known Limitations & Production Notes

- **No arbitrary code execution:** Practice grading supports `mcq` and `objective` exercises only.
- **No streaming chat:** `POST /api/chat/{student_id}` returns standard JSON responses.
- **No server-side diagnostic resume:** `GET /api/students/{id}/diagnostic` does not persist served questions prior to submission; drafts survive soft refreshes within the same tab only.
- **Embedding dimension alignment:** `db_models.py` defaults `EMBEDDING_DIM=3072` while `EMBEDDING_MODEL` defaults to `text-embedding-3-small` (`1536`). Align them before PostgreSQL `pgvector` indexing.
- **In-memory rate limiting:** `slowapi` uses per-process memory; configure Redis for multi-worker deployments.
- **CORS / Rate-limit headers:** Consider adding `expose_headers=["X-Request-ID", "Retry-After"]` in FastAPI CORS middleware and `headers_enabled=True` in `slowapi` for exact browser cooldown timers.
- **Live browser E2E:** Run Playwright/manual QA against a live PostgreSQL + FastAPI instance during staging deployment.

---

## Documentation Index
- [Backend API Reference](docs/API.md)
- [Database Schema](docs/schema.md)
- [Codebase Walkthrough](docs/CODEBASE_EXPLANATION.md)
- [Verified Frontend API Contract & Phase 0 Audit](frontend/docs/api-contract.md)
- [Frontend Implementation Log (Phases 0–6)](frontend/docs/implementation-log.md)
- [Frontend Setup & Deployment Guide](frontend/README.md)
