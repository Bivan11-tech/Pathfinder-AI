# PathfinderAI Codebase Explanation

> Fact-based documentation generated directly from the repository state at `d:\PROJECTS\PathfinderAI` (updated `2026-12-24`). Only implemented code, configuration, data, migrations, and tests are documented below; gaps, mismatches, and unused/superseded code are called out explicitly.

---

## 1. Project Overview

**PathfinderAI** is a **backend-only** Python/FastAPI service (version `0.2.0` in `app/main.py`, **49 OpenAPI paths / 54 operations**) powering the personalized learning loop **Assess → Personalise → Learn → Practise → Adapt → Demonstrate Mastery** for university students. It combines:

- **Deterministic academic rules and scoring** (`DeterministicEngine`): reliability-weighted skill proficiencies (excluding `course_completion` from mastery), goal-based skill gaps, `AND`/`OR` prerequisite and minor-CGPA eligibility filtering, and structured plan validation (unknown/completed courses, semester parity, credit & online credit caps, excluded pairs, per-semester weekly hours, duplicate courses, mastered-skill warnings).
- **Server-side graded assessments & practice** (`DiagnosticService`, `PracticeService`): MCQ diagnostic question bank (21 seeded questions) and MCQ/objective practice exercise bank (14 seeded exercises, intentionally no arbitrary code execution), both supporting admin hybrid AI generation and curation.
- **Learning activity & evidence-based mastery tracking** (`LearningService`, `MasteryService`): tracks study effort separately from verified mastery, classifies mastery levels (`unassessed`, `novice`, `developing`, `proficient`, `mastered`) with confidence scoring, and persists `SkillMasterySnapshot` history.
- **Retrieval-Augmented Generation (RAG)** (`RAGEngine`): PostgreSQL + `pgvector` cosine similarity search with automatic keyword/preference fallback for SQLite or unembedded databases.
- **LLM orchestration via LiteLLM** (`LLMOrchestrator`): schema-validated multi-semester roadmap synthesis with retry/validation feedback, diagnostic & practice content generation, and session-isolated multi-turn AI Learning Buddy chat with graceful `503` handling.
- **Versioned plan adaptation** (`AdaptationService`): non-destructive plan proposals (`active`, `proposed`, `superseded`, `rejected`), structured payload diffs, accept/reject transitions, and evidence-calibrated signal ingestion.
- **JWT auth, RBAC, Alembic migrations & rate limiting**: Argon2 password hashing, DB-backed refresh token rotation/revocation, ownership checks (with `403` enumeration protection), SlowAPI per-route rate limits, and idempotent Alembic migration `0001_learning_platform`.

> **Note:** Although `.codeStructure.txt` references a React/Vite `frontend/`, `Dockerfile`, `docker-compose.yml`, and `README.md`, **none of those exist in the repository**. Only `backend/`, `docs/`, `.gitignore`, and `.codeStructure.txt` are present.

### Tech Stack

| Layer | Technology / Library | Source |
| :--- | :--- | :--- |
| Web Framework | FastAPI `0.115.0`, Uvicorn `0.30.6` (`[standard]`) | `backend/requirements.txt` |
| Validation & Config | Pydantic `2.9.2`, `pydantic-settings` `2.5.2`, `email-validator>=2.2.0`, `python-dotenv` `1.0.1` | `backend/requirements.txt` |
| Database & ORM | PostgreSQL (via `psycopg2-binary` `2.9.9`), SQLAlchemy `2.0.35`, `pgvector` `0.3.5` | `backend/requirements.txt` |
| Migrations | Alembic `>=1.13.0` (`backend/alembic.ini`, `0001_learning_platform.py`) | `backend/requirements.txt`, `backend/alembic/` |
| LLM & Embeddings | LiteLLM `1.48.0` (default chat `openai/gpt-4o-mini`, embedding `text-embedding-3-small`) | `backend/requirements.txt`, `config.py` |
| Auth & Security | `PyJWT>=2.9.0` (HS256), `pwdlib[argon2]>=0.2.1`, `slowapi>=0.1.9` | `backend/requirements.txt` |
| Testing | `pytest` (`8.3.5` observed locally), FastAPI `TestClient`, in-memory SQLite + temp-file Alembic tests | `backend/pytest.ini`, `backend/tests/` |

### High-Level Architecture & Data Flow

```text
                         HTTP Client (JSON / Bearer JWT)
                                        │
                                        ▼
  ┌──────────────────────────────────────────────────────────────────────────────┐
  │ FastAPI App  (backend/app/main.py: create_app)                               │
  │  • SlowAPIMiddleware (rate limiting)                                         │
  │  • CORSMiddleware (settings.cors_origins)                                    │
  │  • HTTP request-logging middleware (X-Request-ID, JSON logs, latency)        │
  │  • Centralized exception handlers (HTTP, 422 validation, 500 catch-all)      │
  └───────────────────────────────────────┬──────────────────────────────────────┘
                                          │
      ┌───────────────────────────────────┴───────────────────────────────────┐
      ▼                                   ▼                                   ▼
  Auth & Core                        Student Learning Loop                 Admin & Catalog
  • api/auth.py (/api/auth/*)        • api/dashboard.py (/dashboard,       • api/courses.py (/courses*)
  • api/routes.py (/health,            /profile)                           • api/resources.py (/resources*)
    /students/onboard, /admin/*)     • api/diagnostics.py (/diagnostic*)   • api/diagnostics.py
                                     • api/learning.py (/activities,         (/api/admin/diagnostics/*)
                                       /progress)                          • api/practice.py
                                     • api/practice.py (/practice*)          (/api/admin/practice/*)
                                     • api/mastery.py (/mastery*, /evidence)
                                     • api/plans.py (/plan*, /signals)
                                     • api/chat.py (/api/chat/*)
                                     • api/feedback.py (/feedback)
      │                                   │                                   │
      ▼                                   ▼                                   ▼
  AuthService               Domain Services (backend/app/services/)       CourseService /
  • Argon2 / PyJWT          • DiagnosticService   • LearningService       ResourceService
  • RefreshToken rotation   • PracticeService     • MasteryService
                            • DashboardService    • AdaptationService
                                          │
                         ┌────────────────┼────────────────┐
                         ▼                ▼                ▼
               DeterministicEngine   LLMOrchestrator   RAGEngine
               • rules & prereqs     • plan loop       • pgvector <=> search
               • proficiency & gaps  • Q/ex generation • SQLite/no-embed
               • plan validation     • chat_turn         keyword fallback
                         │                │                │
                         │                ▼                │
                         │           LiteLLM API           │
                         │   (completion() / embedding())  │
                         ▼                ▼                ▼
                  ┌──────────────────────────────────────────────┐
                  │ SQLAlchemy ORM  (20 tables, db_models.py)    │
                  │ PostgreSQL + pgvector  (Alembic migrations)  │
                  └──────────────────────────────────────────────┘
```

---

## 2. Directory Structure

Generated/vendor directories (`.venv`, `__pycache__`, `.pytest_cache`, `.git`, etc.) are excluded.

```text
PathfinderAI/
├── .codeStructure.txt                     # Older planned full-stack layout snapshot (out of date)
├── .gitignore                             # Ignores .env secrets, Python artifacts, frontend builds, DB files, logs
├── docs/
│   ├── API.md                             # API endpoint documentation (49 paths / 54 operations)
│   ├── CODEBASE_EXPLANATION.md            # This document
│   ├── PROMPT.docx                        # Binary specification document (not inspected)
│   ├── PROMPT.md                          # Backend upgrade specification/prompt
│   └── schema.md                          # Complete Mermaid ER diagram for all 20 tables
└── backend/
    ├── .env                               # Local runtime env file (gitignored; values intentionally not read)
    ├── .env.example                       # Template for DATABASE_URL, LiteLLM, auth, CORS, and ENVIRONMENT
    ├── alembic.ini                        # Alembic configuration (sqlalchemy.url left blank; read from settings)
    ├── pytest.ini                         # Sets pythonpath=. and disables zarr plugin (-p no:zarr)
    ├── requirements.txt                   # Python dependencies
    ├── alembic/
    │   ├── env.py                         # Connects Alembic to settings.DATABASE_URL & Base.metadata; SQLite Vector compile
    │   ├── script.py.mako                 # Migration file template
    │   └── versions/
    │       └── 0001_learning_platform.py  # Idempotent initial/extension migration creating or extending all 20 tables
    ├── app/                               # Implicit namespace package (no __init__.py files anywhere in app/)
    │   ├── main.py                        # FastAPI app factory, lifespan init/seed/index, middleware, 14 router mounts
    │   ├── api/
    │   │   ├── auth.py                    # /api/auth/* (register, login, refresh, logout, me)
    │   │   ├── chat.py                    # /api/chat/{student_id}* (send turn, list/get/delete sessions)
    │   │   ├── courses.py                 # /api/courses*, /api/students/{id}/eligible-courses
    │   │   ├── dashboard.py               # /api/students/{id}/dashboard, /profile (GET/PUT)
    │   │   ├── diagnostics.py             # /api/students/{id}/diagnostic*, /api/admin/diagnostics/*
    │   │   ├── feedback.py                # /api/students/{id}/feedback (POST/GET)
    │   │   ├── learning.py                # /api/students/{id}/activities*, /progress
    │   │   ├── mastery.py                 # /api/students/{id}/mastery*, /evidence
    │   │   ├── plans.py                   # /api/students/{id}/plan*, /signals
    │   │   ├── practice.py                # /api/practice/{id}, /api/students/{id}/practice*, /api/admin/practice/*
    │   │   ├── resources.py               # /api/resources*, /api/students/{id}/recommended-resources
    │   │   └── routes.py                  # /api/health, /students/onboard, /admin/students/{id}, /admin/reset
    │   ├── core/
    │   │   ├── config.py                  # Pydantic BaseSettings, production checks, CORS parsing
    │   │   ├── database.py                # SQLAlchemy engine, SessionLocal, Base, init_db, check_db_health, get_db
    │   │   ├── dependencies.py            # Bearer JWT auth, require_admin, get_authorized_student
    │   │   ├── limiter.py                 # Shared SlowAPI Limiter keyed by client IP
    │   │   └── security.py                # Argon2 password hashing, SHA-256 token hashing, JWT encode/decode
    │   ├── models/
    │   │   ├── db_models.py               # 20 SQLAlchemy ORM models (8 static/catalog, 2 auth, 10 dynamic)
    │   │   └── schemas.py                 # Pydantic request/response schemas across all routers
    │   └── services/
    │       ├── adaptation_service.py      # Plan history, structured diff, accept/reject, signal-driven proposal
    │       ├── auth_service.py            # Register, login, refresh rotation, logout, user serialization
    │       ├── course_service.py          # Course explorer filtering/sorting/pagination & eligibility details
    │       ├── dashboard_service.py       # Real-data dashboard aggregation, profile serialization, next actions
    │       ├── deterministic_engine.py    # Rules, proficiency, gaps, AND/OR prereqs, strict plan validation
    │       ├── diagnostic_service.py      # Diagnostic quiz start/submit/grade/history + admin hybrid generation
    │       ├── learning_service.py        # Study activity CRUD and effort-only progress aggregation
    │       ├── llm_orchestrator.py        # Plan synthesis loop, Q/exercise generation, isolated chat_turn
    │       ├── mastery_service.py         # Reliability-weighted mastery, confidence, levels, snapshots, evidence
    │       ├── practice_service.py        # MCQ/objective evaluators, attempt tracking, admin hybrid generation
    │       ├── rag_engine.py              # Embedding indexing, pgvector cosine search, keyword/pref fallback
    │       ├── resource_service.py        # Resource browsing/filtering and gap/format-aware recommendations
    │       └── seed_loader.py             # Idempotent/force-reset loader for all 6 seed JSON files + RAG trigger
    ├── data/
    │   ├── courses.json                   # 7 skills and 6 courses with prerequisites and skill coverage maps
    │   ├── diagnostic_questions.json      # 21 MCQ diagnostic questions (all 7 skills, beginner/interm./advanced)
    │   ├── practice_exercises.json        # 14 practice exercises (all 7 skills, mcq & objective, 3 difficulties)
    │   ├── profiles.json                  # Seed student profile (S1024, Aarav Sharma) and initial evidence
    │   ├── resources.json                 # 4 open learning resources (MIT OCW, NeetCode, NPTEL)
    │   └── rules.json                     # 3 academic rules (max credits, minor CGPA, max online credits)
    └── tests/
        ├── test_auth_and_security.py              # 9 tests: Argon2, prod config, auth lifecycle, RBAC, rate limit
        ├── test_deterministic_engine.py           # 2 tests: weighted proficiency/gaps, prereqs/validation
        ├── test_diagnostics.py                    # 5 tests: seed bank, answer hiding, grading, errors, admin AI gen
        ├── test_end_to_end_flow.py                # 1 test: mocked v1->v2->v3 adaptation + multi-turn chat
        ├── test_migrations_and_models.py          # 3 tests: Alembic fresh/legacy upgrades, constraints
        ├── test_orchestration_and_api.py          # 1 test + shared _build_test_app_and_db / _auth_headers helpers
        ├── test_phase5_apis.py                    # 5 tests: dashboard, profile update/replan, courses, resources
        ├── test_phase6_learning_and_practice.py   # 4 tests: practice seed, activities, scoring, admin AI gen
        ├── test_phase7_mastery.py                 # 3 tests: weighting/confidence, no false mastery, snapshots
        ├── test_phase8_adaptation.py              # 2 tests: constraint violations, history/compare/accept/reject
        ├── test_phase9_chat_and_feedback.py       # 3 tests: chat session isolation/CRUD, 503 fallback, feedback
        └── test_rag_engine.py                     # 3 tests: fallback retrieval, skill coverage, mocked embeddings
```

---

## 3. Entry Points & Execution Flow

### Application Startup (`backend/app/main.py`)

Importing `app.main` triggers:

1. `app.core.config` instantiates `settings = Settings()`, loading `.env` and running `_validate_security()` (fails fast in `production` if `SECRET_KEY < 32` chars or CORS allows `*`; generates an ephemeral key in dev/non-prod when unset).
2. `app.core.database` creates `engine`, `SessionLocal`, and `Base` from `settings.DATABASE_URL` (`check_same_thread=False` for SQLite; `pool_pre_ping=True` otherwise).
3. `app.core.limiter` creates the global SlowAPI `limiter`.
4. `_configure_logging()` attaches a JSON-formatted stdout `StreamHandler` at `INFO` level if root has no handlers.
5. `create_app()` wires `lifespan`, `SlowAPIMiddleware`, `RateLimitExceeded` handler, `CORSMiddleware`, HTTP request-logging middleware (`X-Request-ID`, status, `duration_ms`), centralized exception handlers, and **14 router mounts** (`auth_router`, `chat_router`, `dashboard_router`, `diagnostics_router`, `admin_diagnostics_router`, `courses_router`, `resources_router`, `learning_router`, `mastery_router`, `plans_router`, `practice_router`, `admin_practice_router`, `feedback_router`, `api_router`).

On ASGI `lifespan` startup:

1. `init_db()` runs `CREATE EXTENSION IF NOT EXISTS vector` (PostgreSQL only) and `Base.metadata.create_all(bind=engine)`.
2. Opens a `SessionLocal()` session and calls `load_seed_data(db, force_reset=False)`:
   - Empty DB: loads `rules.json`, `courses.json`, `resources.json`, `profiles.json`, `diagnostic_questions.json`, and `practice_exercises.json`, then calls `index_rag_if_configured(db, force_reembed=False)`.
   - Already-seeded DB: idempotently seeds any missing diagnostic questions and practice exercises, then calls `index_rag_if_configured(db, force_reembed=False)`.
3. If `settings.LLM_API_KEY` is set, `lifespan` calls `RAGEngine(db).index_knowledge_base()` again (benign skip on already-embedded rows; logs warning on error).
4. Closes the startup session.

### Typical Request Traces

#### A. End-to-End Learning Loop

1. **Auth (`POST /api/auth/register` or `/login`)** → `AuthService` hashes/verifies Argon2 password, stores SHA-256 hash + `jti` in `refresh_tokens`, returns Bearer access + refresh JWTs.
2. **Onboarding (`POST /api/students/onboard`)** → creates `Student` linked to `current_user.user_id` (non-admins limited to one profile). Non-admin `initial_skills` are forcibly recorded as `source_type="self_declared"`, `reliability_weight=0.3` (admins may seed verified source types at `1.0`). Returns initial proficiencies, gaps, and eligible course count.
3. **Diagnostic (`GET /api/students/{id}/diagnostic` → `POST .../diagnostic/submit`)**:
   - `DiagnosticService.start_diagnostic()` prioritizes gap skills in round-robin order, strips `correct_answer`/`explanation`, creates a `DiagnosticAttempt(status="in_progress")`.
   - `submit_diagnostic()` grades answers server-side (case-insensitive trimmed equality), records `DiagnosticResponse` rows, persists verified `StudentSkillEvidence` (`reliability_weight=1.0`), records `SkillMasterySnapshot` rows, commits atomically, and then attempts `LLMOrchestrator.generate_validated_plan()`. If the LLM fails, diagnostic scores remain saved and `plan_status="skipped_llm_unavailable"` is returned.
4. **Learning & Practice**:
   - `POST/GET/PUT /api/students/{id}/activities` and `GET .../progress` track study effort only (`LearningActivity`), never creating mastery evidence.
   - `POST /api/students/{id}/practice/{exercise_id}/submit` evaluates `mcq`/`objective` via `ExerciseEvaluator` subclasses (no code execution), appends `PracticeAttempt`, writes `StudentSkillEvidence(source_type="practice_exercise", reliability_weight=0.7)`, and records a `SkillMasterySnapshot`.
5. **Mastery (`GET /api/students/{id}/mastery`, `/mastery/{skill_id}`, `/evidence`)** → `MasteryService` computes reliability-weighted scores (ignoring `course_completion`), confidence (`0.55 * max_reliability + 0.45 * min(1.0, total_weight / 2.5)`), mastery levels, completed-course coverage without fake mastery, and historical snapshot timelines.
6. **Plan Generation & Adaptation (`/plan*`, `/signals`)**:
   - `LLMOrchestrator.generate_validated_plan()` builds RAG-ranked context (`DeterministicEngine` + `RAGEngine`), runs LiteLLM `completion()` (`json_mode=True`, up to `max_validation_attempts=3`) with `GeneratedPlanPayload` validation and `DeterministicEngine.validate_plan()` feedback loop, and saves a new versioned `LearningPlan` (`status="active"` or `"proposed"` depending on `activate` and whether an active plan exists).
   - `POST /api/students/{id}/signals` calls `AdaptationService.adapt_from_signal()`, which skips evidence writes for non-mastery signals (`resource_completion`, `time_spent`, `repeated_errors`), records calibrated evidence + snapshot otherwise, generates a **proposed** version (`activate=auto_accept`, leaving the current active plan intact by default), computes a structured diff (`added`/`removed`/`modified`), and saves `adaptation_metadata`. Students inspect via `/plan/history` or `/plan/compare/{a}/{b}` and explicitly transition via `/plan/{version}/accept` or `/reject`.
7. **Buddy Chat (`POST /api/chat/{id}`, `GET/DELETE /api/chat/{id}/sessions*`)** → `LLMOrchestrator.chat_turn()` loads the active plan, last 8 messages scoped by **both** `student_id` and `session_id`, top 6 gaps, last 5 evidence rows, last 5 learning activities, academic constraints/preferences/completed courses, and top 5 RAG resources. On LLM failure, `api/chat.py` returns HTTP `503`.
8. **Feedback (`POST/GET /api/students/{id}/feedback`)** → stores/queries validated 1–5 ratings for `roadmap_recommendation`, `learning_resource`, `ai_buddy`, or `practice_question`.

---

## 4. Core Modules & Key Files

### Core Infrastructure (`backend/app/core/`)

| File | Key Symbols | Purpose |
| :--- | :--- | :--- |
| `config.py` | `Settings`, `settings` | Loads `.env` (case-sensitive, ignores extras). Validates `SECRET_KEY` (>= 32 chars) and non-wildcard CORS origins when `ENVIRONMENT=production`; generates an ephemeral key otherwise. |
| `database.py` | `engine`, `SessionLocal`, `Base`, `init_db()`, `check_db_health()`, `get_db()` | SQLAlchemy engine/session factory. `init_db()` enables `pgvector` on PostgreSQL and runs `create_all()`. `check_db_health()` is unused. |
| `dependencies.py` | `bearer_scheme`, `get_current_user()`, `require_admin()`, `get_authorized_student()` | Enforces Bearer access JWTs, active users, admin role, and student ownership (returns `403` to non-admins for missing IDs to avoid enumeration). |
| `limiter.py` | `limiter` | Shared SlowAPI `Limiter` keyed by `get_remote_address`, toggled by `RATE_LIMIT_ENABLED`. |
| `security.py` | `hash_password()`, `verify_password()`, `hash_token()`, `create_access_token()`, `create_refresh_token()`, `decode_token()` | Argon2 hashing (`pwdlib`), SHA-256 refresh token hashing, HS256 JWT encode/decode with `sub`, `role`, `type`, `jti`, `iat`, `exp`. |

### API Routers (`backend/app/api/`)

| File | Prefix / Tag | Endpoints |
| :--- | :--- | :--- |
| `auth.py` | `/api/auth` (`Authentication`) | `POST /register` (201, login limit), `POST /login` (login limit), `POST /refresh` (login limit), `POST /logout` (auth), `GET /me` (auth) |
| `routes.py` | `/api` (`PathfinderAI`) | `GET /health` (public), `POST /students/onboard` (auth, 201), `GET/PUT /admin/students/{student_id}` (admin), `POST /admin/reset` (admin) |
| `dashboard.py` | `/api/students` (`Dashboard & Profile`) | `GET /{student_id}/dashboard`, `GET /{student_id}/profile`, `PUT /{student_id}/profile` (AI limit; optional replan on plan-impacting field changes) |
| `courses.py` | `/api` (`Courses`) | `GET /courses` (public), `GET /courses/{course_code}` (public), `GET /courses/{course_code}/skills` (public), `GET /students/{student_id}/eligible-courses` (owner/admin) |
| `resources.py` | `/api` (`Learning Resources`) | `GET /resources` (public), `GET /resources/{resource_id}` (public), `GET /students/{student_id}/recommended-resources` (owner/admin) |
| `diagnostics.py` | `/api/students` & `/api/admin/diagnostics` | `GET /{id}/diagnostic`, `POST /{id}/diagnostic/submit` (AI limit), `GET /{id}/diagnostic/history`, `GET /{id}/diagnostic/{attempt_id}`; Admin: `POST /generate` (AI limit), `GET /questions`, `PATCH /questions/{question_id}` |
| `learning.py` | `/api/students` (`Learning Activities`) | `POST /{id}/activities` (201), `GET /{id}/activities`, `PUT /{id}/activities/{activity_id}`, `GET /{id}/progress` |
| `practice.py` | `/api` & `/api/admin/practice` | `GET /practice/{exercise_id}` (public, answers stripped), `GET /students/{id}/practice`, `GET /students/{id}/practice/history`, `POST /students/{id}/practice/{exercise_id}/submit` (AI limit); Admin: `POST /generate` (AI limit), `GET /exercises`, `PATCH /exercises/{exercise_id}` |
| `mastery.py` | `/api/students` (`Mastery & Evidence`) | `GET /{id}/mastery`, `GET /{id}/mastery/{skill_id}`, `GET /{id}/evidence` |
| `plans.py` | `/api/students` (`Learning Plans & Adaptation`) | `GET /{id}/plan` (`404` if explicit `version` missing), `POST /{id}/plan/generate` (AI limit), `GET /{id}/plan/history`, `GET /{id}/plan/compare/{version_a}/{version_b}`, `POST /{id}/plan/{version}/accept`, `POST /{id}/plan/{version}/reject`, `POST /{id}/signals` (AI limit) |
| `chat.py` | `/api/chat` (`AI Learning Buddy`) | `POST /{id}` (AI limit, `503` on LLM error), `GET /{id}/sessions`, `GET /{id}/sessions/{session_id}`, `DELETE /{id}/sessions/{session_id}` |
| `feedback.py` | `/api/students` (`Feedback`) | `POST /{id}/feedback` (201), `GET /{id}/feedback` |

### Services (`backend/app/services/`)

| File | Key Symbols | Responsibility & Dependencies |
| :--- | :--- | :--- |
| `auth_service.py` | `AuthService`, `normalize_email`, `serialize_user` | Registration (always `role="student"`), login, refresh rotation, logout (single token or all user tokens). |
| `deterministic_engine.py` | `GOAL_TARGET_SKILLS`, `DeterministicEngine`, `_infer_semester_parity`, `_prerequisites_satisfied`, `_collect_excluded_pairs` | Rule lookup, weighted proficiency (ignoring `course_completion`), gap calculation, `AND`/`OR` prerequisite eligibility, and strict `validate_plan()` returning `{is_valid, violations, errors, warnings}`. |
| `rag_engine.py` | `RAGEngine` | LiteLLM `embedding()` indexing, PostgreSQL `pgvector` cosine distance queries (`<=>`), and keyword + `preferred_formats` fallback when on SQLite or unembedded. |
| `llm_orchestrator.py` | `PlannedItem`, `SemesterPlan`, `GeneratedPlanPayload`, `GeneratedDiagnosticBatch`, `GeneratedPracticeBatch`, `LLMOrchestrator` | LiteLLM `completion()` wrapper with retries/timeout, validated plan loop (with mastered-skill warning detection), MCQ diagnostic & MCQ/objective practice generation, session-isolated `chat_turn()`. |
| `adaptation_service.py` | `AdaptationService`, `compute_plan_diff` | Non-destructive signal adaptation, reliability calibration, structured diffing, version history/compare, accept/reject state transitions. |
| `diagnostic_service.py` | `DiagnosticService` | Gap-prioritized round-robin selection, answer-stripping serialization, atomic server-side grading + evidence + snapshot + optional plan generation, admin AI question generation & curation. |
| `practice_service.py` | `ExerciseEvaluator`, `_MCQEvaluator`, `_ObjectiveTextEvaluator`, `PracticeService` | Extensible evaluator interface (no code execution), attempt numbering, `0.7`-weight evidence + snapshot, admin AI generation & curation. |
| `learning_service.py` | `ALLOWED_ACTIVITY_TYPES`, `LearningService` | Tracks `resource_opened`, `learning_started`, `learning_completed` activities and effort-only rollups (no mastery writes). |
| `mastery_service.py` | `SOURCE_RELIABILITY_DEFAULTS`, `VERIFIED_RELIABILITY_THRESHOLD`, `compute_confidence`, `classify_mastery_level`, `MasteryService` | Weighted mastery, confidence, level classification, completed-course vs. verified-mastery separation, evidence pagination, historical `SkillMasterySnapshot` persistence. |
| `dashboard_service.py` | `DashboardService`, `serialize_student_profile` | Aggregates real DB records (no fabricated metrics), distinguishes verified vs. self-declared skills, builds contextual `recommended_next_actions`. |
| `course_service.py` | `CourseService` | Search/filter/sort/paginate courses with prerequisites and skills; eligible-course view wrapping `DeterministicEngine`. |
| `resource_service.py` | `ResourceService` | Browse/filter/sort/paginate resources; gap/format/difficulty recommendations via `RAGEngine` with human-readable rationales. |
| `seed_loader.py` | `seed_diagnostic_questions`, `seed_practice_exercises`, `load_seed_data`, `index_rag_if_configured` | Loads all 6 JSON files; `force_reset=True` clears 18 tables while preserving `users` and `refresh_tokens`. |

---

## 5. Data Layer & Schemas

### SQLAlchemy ORM Models (`backend/app/models/db_models.py`, 20 tables)

Vector column dimension is read at import time via `EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "3072"))`. See [docs/schema.md](schema.md) for the full Mermaid ER diagram.

#### Static / Catalog Tables (8)

| Table | Model | PK | Notable Constraints / Columns |
| :--- | :--- | :--- | :--- |
| `courses` | `Course` | `course_code` | `title`, `department`, `credits`, `course_type`, `mode`, `syllabus_text`, `embedding` (`Vector(EMBEDDING_DIM)`), `semester_offered` |
| `course_prerequisites` | `CoursePrerequisite` | `id` | `UNIQUE(course_code, prereq_course_code)` (`uq_course_prereq`), `logic_group` (`AND`/`OR`) |
| `skills` | `Skill` | `skill_id` | `name`, `category`, `description` |
| `course_skill_map` | `CourseSkillMap` | `id` | `UNIQUE(course_code, skill_id)` (`uq_course_skill`), `coverage_level` |
| `academic_rules` | `AcademicRule` | `rule_id` | `rule_type` (indexed), `branch_scope`, `threshold_value`, `description` |
| `learning_resources` | `LearningResource` | `resource_id` | FK `skill_id`, `title`, `source_type`, `url`, `estimated_hours`, `difficulty`, `embedding` (`Vector(EMBEDDING_DIM)`) |
| `diagnostic_questions` | `DiagnosticQuestion` | `question_id` | FK `skill_id`, `question_text`, `question_type`, `options` (JSON), `correct_answer`, `explanation`, `difficulty`, `marks`, `is_active` |
| `practice_exercises` | `PracticeExercise` | `exercise_id` | FK `skill_id`, `title`, `description`, `difficulty`, `question_type`, `content` (JSON), `expected_answer`, `max_score`, `estimated_minutes`, `is_active` |

#### Auth Tables (2)

| Table | Model | PK | Notable Constraints / Columns |
| :--- | :--- | :--- | :--- |
| `users` | `User` | `user_id` (`usr_<16hex>`) | `email` (unique, indexed), `password_hash`, `role` (default `"student"`), `is_active`, timestamps |
| `refresh_tokens` | `RefreshToken` | `id` | FK `user_id`, `token_jti` (unique, indexed), `token_hash` (unique SHA-256), `expires_at`, `revoked`, `revoked_at` |

#### Dynamic / Student Tables (10)

| Table | Model | PK | Notable Constraints / Columns |
| :--- | :--- | :--- | :--- |
| `students` | `Student` | `student_id` | `user_id` (nullable unique FK → `users`, `SET NULL`), academic fields, `completed_courses`/`declared_interests`/`constraints`/`preferences` (JSON) |
| `student_skill_evidence` | `StudentSkillEvidence` | `evidence_id` | FKs `student_id`, `skill_id`; index `(student_id, skill_id)`; `proficiency_score`, `source_type`, `reliability_weight`, `updated_at` |
| `diagnostic_attempts` | `DiagnosticAttempt` | `attempt_id` (`diag_<16hex>`) | FK `student_id`; index `(student_id, status)`; `started_at`, `submitted_at`, `total_score`, `status` |
| `diagnostic_responses` | `DiagnosticResponse` | `response_id` | `UNIQUE(attempt_id, question_id)`; FKs `attempt_id`, `question_id`; `submitted_answer`, `is_correct`, `score`, `time_taken_seconds` |
| `learning_activities` | `LearningActivity` | `activity_id` | FKs `student_id`, `resource_id`; index `(student_id, created_at)`; `activity_type`, `duration_minutes`, `completed`, `completion_percentage` |
| `practice_attempts` | `PracticeAttempt` | `attempt_id` | `UNIQUE(student_id, exercise_id, attempt_number)`; index `(student_id, created_at)`; `submitted_answer`, `score`, `feedback` |
| `student_feedback` | `StudentFeedback` | `feedback_id` | FK `student_id`; index `(feedback_type, reference_id)`; `rating`, `comment`, `created_at` |
| `skill_mastery_snapshots` | `SkillMasterySnapshot` | `snapshot_id` | FKs `student_id`, `skill_id`; index `(student_id, skill_id, created_at)`; `mastery_score`, `confidence`, `mastery_level`, `evidence_count` |
| `learning_plans` | `LearningPlan` | `plan_id` | `UNIQUE(student_id, version)`; index `(student_id, is_active)`; `is_active`, `status`, `plan_payload` (JSON), `adaptation_metadata` (JSON), `parent_version`, `created_reason`, `accepted_at`, `created_at`, `updated_at` |
| `chat_messages` | `ChatMessage` | `id` | FK `student_id`; index `(student_id, session_id)`; `session_id` (default `"default"`), `role`, `content`, `created_at` |

### Migrations

- **Alembic** is configured via `backend/alembic.ini` and `backend/alembic/env.py` (reads `settings.DATABASE_URL`, registers `Vector` → `TEXT` for SQLite, enables `render_as_batch` on SQLite).
- Single revision `0001_learning_platform.py`: defensively creates missing base tables, extends legacy `students` (`user_id`), `learning_plans` (`status`, `adaptation_metadata`, `parent_version`, `accepted_at`, `updated_at`, unique constraint/index), and `chat_messages` (`session_id` + indexes), and creates all new tables. `downgrade()` cleanly reverses the additions.

### Pydantic Schemas

- **`backend/app/models/schemas.py`**: Auth (`RegisterRequest`, `LoginRequest`, `RefreshTokenRequest`, `LogoutRequest`, `TokenResponse`, `UserResponse`, `AuthResponse`), Onboarding/Profile (`InitialSkillInput`, `OnboardStudentRequest`, `StudentProfileUpdateRequest`, `AdminStudentUpdateRequest`), Diagnostics (`DiagnosticAnswer`, `DiagnosticSubmitRequest`, `GenerateDiagnosticQuestionsRequest`, `UpdateDiagnosticQuestionRequest`), Adaptation/Chat/Feedback (`SignalRequest`, `PlanRejectRequest`, `ChatRequest`, `CreateFeedbackRequest`), Learning/Practice (`CreateLearningActivityRequest`, `UpdateLearningActivityRequest`, `PracticeSubmitRequest`, `GeneratePracticeExercisesRequest`, `UpdatePracticeExerciseRequest`).
- **`backend/app/services/llm_orchestrator.py`**: LLM structured-output validation (`PlannedItem`, `SemesterPlan`, `GeneratedPlanPayload`, `GeneratedDiagnosticQuestion`, `GeneratedDiagnosticBatch`, `GeneratedPracticeExercise`, `GeneratedPracticeBatch`).

---

## 6. Configuration & Environment

Managed via `Settings` in `backend/app/core/config.py` (reads `.env` relative to the working directory), except `EMBEDDING_DIM`. Secret values from `backend/.env` were intentionally **not** read or copied.

| Variable | Default (`config.py`) | In `.env.example` | Purpose / Notes |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://postgres:postgres@db:5432/pathfinder_ai` | Yes | SQLAlchemy & Alembic connection string. |
| `LLM_MODEL` | `openai/gpt-4o-mini` | Yes | LiteLLM model identifier for `completion()`. |
| `LLM_API_KEY` | `""` | Yes | Provider API key; when empty, RAG indexing is skipped and `/api/health` reports `not_configured`. |
| `LLM_API_BASE` | `None` | Yes | Optional custom base URL for OpenAI-compatible/LiteLLM gateways. |
| `EMBEDDING_MODEL` | `text-embedding-3-small` | Yes | LiteLLM embedding model used by `RAGEngine`. |
| `EMBEDDING_DIM` | `3072` (`os.getenv`) | **No** | Read directly in `db_models.py` and `0001_learning_platform.py`, bypassing `Settings`. |
| `SEED_DATA_DIR` | `<backend>/data` | No | Directory containing the 6 seed JSON files. |
| `SECRET_KEY` | `""` (ephemeral in non-prod) | Yes | HS256 signing key; required (`>= 32` chars) when `ENVIRONMENT=production`. |
| `JWT_ALGORITHM` | `HS256` | No | Algorithm for `PyJWT`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | Yes | Access token TTL (`>= 1`). |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Yes | Refresh token TTL (`>= 1`). |
| `FRONTEND_URL` | `http://localhost:3000` | Yes | Added to deduplicated CORS origins. |
| `ALLOWED_ORIGINS` | `""` | Yes | Comma-separated CORS origins; `*` disallowed in production. |
| `ENVIRONMENT` | `development` | Yes | Lowercased; `production` enables strict secret & CORS validation. |
| `RATE_LIMIT_ENABLED` | `True` | No | Global SlowAPI toggle. |
| `LOGIN_RATE_LIMIT` | `10/minute` | No | Applied to `/api/auth/register`, `/login`, `/refresh`. |
| `AI_RATE_LIMIT` | `20/minute` | No | Applied to AI/plan/diagnostic-submit/practice-submit/profile-update/chat/admin-generate endpoints. |

### External Services & APIs

- **PostgreSQL + `pgvector`**: Primary relational store and cosine-distance vector index.
- **LiteLLM Provider**: Runtime calls to `litellm.completion()` and `litellm.embedding()` using configured credentials.
- **External reference URLs** (`resources.json`): Informational links to MIT OCW, NeetCode, and NPTEL (not fetched by the backend).

---

## 7. Testing & Build

### Running Locally

No `Dockerfile`, `docker-compose.yml`, or build step exists. From `backend/`:

```bash
pip install -r requirements.txt
cp .env.example .env   # set DATABASE_URL, LLM_API_KEY, SECRET_KEY, etc.
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs are served at `http://localhost:8000/docs` and `http://localhost:8000/redoc`.

### Test Suite (`backend/tests/`, 12 files, 41 tests)

`backend/pytest.ini` sets `pythonpath = .` and `addopts = -p no:zarr`. Tests use in-memory SQLite (and temp SQLite files for Alembic tests) plus monkeypatched LiteLLM calls, requiring no external DB or API key.

| File | Count | Coverage |
| :--- | :---: | :--- |
| `test_auth_and_security.py` | 9 | Argon2, prod config checks, auth lifecycle & rotation, expiry, inactive users, RBAC/ownership/enumeration, onboarding link, health/500 masking, rate limiting |
| `test_deterministic_engine.py` | 2 | Weighted proficiency/gaps, prerequisites & plan validation |
| `test_diagnostics.py` | 5 | Seed integrity/idempotency, answer hiding/filtering, server-side grading + evidence + history + plan, validation & LLM fallback, admin AI generation/curation |
| `test_end_to_end_flow.py` | 1 | Mocked-LLM flow: v1 → high/low signals (v2/v3) → multi-turn chat persistence |
| `test_migrations_and_models.py` | 3 | Alembic fresh upgrade/downgrade, legacy DB data preservation & backfill, new model unique constraints |
| `test_orchestration_and_api.py` | 1 | Health + mocked `generate_validated_plan()`; also provides shared `_build_test_app_and_db`, `_auth_headers`, `_valid_plan_json` |
| `test_phase5_apis.py` | 5 | Empty/populated dashboard (no fabricated metrics), profile GET/PUT/replan, courses explorer/eligibility, resources/recommendations |
| `test_phase6_learning_and_practice.py` | 4 | Practice seed integrity, activity CRUD & no-false-mastery, practice scoring/history/evidence/no-code-exec, admin AI generation/curation |
| `test_phase7_mastery.py` | 3 | Weighting/confidence/verified vs. self-declared, no false mastery from course completion, snapshots & evidence filters |
| `test_phase8_adaptation.py` | 2 | Deterministic academic constraint violations, history/compare/accept/reject without overwriting active plan |
| `test_phase9_chat_and_feedback.py` | 3 | Chat session isolation/context/CRUD, graceful `503` on LLM failure, feedback validation/filters/ownership |
| `test_rag_engine.py` | 3 | Fallback retrieval & `allowed_course_codes`, resource retrieval & skill coverage, mocked embeddings |

Run from `backend/`:

```bash
pytest -v
```

**Observed result** (Python `3.11.5`, pytest `8.3.5` on Windows): **41 passed, 17 warnings in 46.52s** (warnings are Pydantic `ReadOnly` `TypedDict` warnings from third-party libraries).

---

## 8. Gotchas, Technical Debt & Potential Issues

### Still Active / Newly Observed Issues

1. **Skill ID mismatch (`dbms` / `linear_algebra` vs. `databases` / `linear_alg`)**:
   - `GOAL_TARGET_SKILLS` in `deterministic_engine.py` still uses `"dbms"` and `"linear_algebra"` (plus 6 other IDs absent from `courses.json`).
   - Five services (`dashboard_service.py`, `diagnostic_service.py`, `mastery_service.py`, `practice_service.py`, `resource_service.py`) duplicate `_SKILL_ALIASES = {"dbms": "databases", "linear_algebra": "linear_alg"}` to work around it.
   - `DeterministicEngine.compute_skill_gaps()` and `LLMOrchestrator._build_student_context()` do **not** apply the alias map, so `SDE` still reports `"dbms"` as a `65.0` unverified gap even with `"databases"` evidence, and RAG resource filtering in `LLMOrchestrator` can still miss `RES03` (`skill_id="databases"`).

2. **`target_goal` free-text vs. enum keys**:
   - `profiles.json` uses `"Software engineering role after graduation"`, while `GOAL_TARGET_SKILLS` only defines `"SDE"`, `"Higher_Studies"`, `"UPSC"`, and `"Startup"` (silently falling back to `"SDE"`).

3. **`LLMOrchestrator._extract_preferred_formats()` still misses `formats`**:
   - `ResourceService.recommend_for_student()` checks `preferred_formats`, `formats`, and `format` (matching `profiles.json`). `LLMOrchestrator._extract_preferred_formats()` still checks only `preferred_formats` and `format`, ignoring `S1024`'s `preferences.formats`.

4. **`EMBEDDING_DIM` default (`3072`) mismatches `EMBEDDING_MODEL` default (`text-embedding-3-small`, 1536 dims)**:
   - Both `db_models.py` and `alembic/versions/0001_learning_platform.py` read `os.getenv("EMBEDDING_DIM", "3072")` directly (bypassing `Settings` and absent from `.env.example`).

5. **Two `adapt_from_signal()` implementations**:
   - `AdaptationService.adapt_from_signal()` (called by `POST /api/students/{id}/signals`) is the current implementation: non-active proposals by default, calibrated reliability, no evidence for non-mastery signals, snapshot recording, structured diff metadata.
   - The older `LLMOrchestrator.adapt_from_signal()` method remains unused in `llm_orchestrator.py` (hardcodes `reliability_weight=1.0`, skips snapshots and `adaptation_metadata`).

6. **Invalid plans still persisted on retry exhaustion**:
   - `LLMOrchestrator.generate_validated_plan()` persists the last schema-valid JSON plan even if all `max_validation_attempts` fail `validate_plan()` (marked with `validation.is_valid = False` and `violations`).

7. **Diagnostic endpoint quirks**:
   - `GET /api/students/{student_id}/diagnostic` creates a new `DiagnosticAttempt` row on every call (non-idempotent `GET`).
   - `DiagnosticService.submit_diagnostic()` checks attempt ownership and duplicate `question_id`s, but does not verify that submitted `question_id`s match the questions served when that attempt started.

8. **Unused `Student.constraints` keys**:
   - `open_electives_remaining` and `credit_headroom_next_sem` in `profiles.json` are never evaluated by `DeterministicEngine` (`_collect_excluded_pairs` reads only `excluded_pairs` from `constraints`/`preferences`).

9. **Schema/validation inconsistencies**:
   - `OnboardStudentRequest.completed_courses` and `AdminStudentUpdateRequest.completed_courses` accept only `list[str]`, whereas `StudentProfileUpdateRequest.completed_courses` accepts `list[str | dict[str, Any]]` (matching `profiles.json`).
   - `AdminStudentUpdateRequest` omits the `ge`/`le` bounds enforced on `OnboardStudentRequest` and `StudentProfileUpdateRequest`.
   - `onboard_student()` and `AdaptationService.adapt_from_signal()` do not pre-validate that submitted `skill_id`s exist in `skills` before writing (FK violation → `500` on PostgreSQL).

10. **No admin bootstrap or user-to-seeded-student linking endpoint**:
    - `POST /api/auth/register` always sets `role="student"`, and seeded `S1024` has `user_id=None`. `POST /api/admin/reset` preserves `users` and `refresh_tokens`.

11. **Public unauthenticated catalog endpoints**:
    - `GET /api/courses*`, `GET /api/resources*`, and `GET /api/practice/{exercise_id}` do not require authentication (`get_public_exercise()` strips `expected_answer` and `explanation`).

12. **Minor redundancy, unused helpers & repo hygiene**:
    - `init_db()` (`create_all()`) still runs on startup in `main.py` alongside Alembic migrations.
    - Duplicate startup RAG indexing: `lifespan` calls `load_seed_data()` (which triggers `index_rag_if_configured()`) and then immediately calls `RAGEngine(db).index_knowledge_base()` again when `LLM_API_KEY` is set.
    - Repeated `StudentSkillEvidence` submissions append rows rather than upserting or decaying old evidence.
    - Unused helpers: `database.check_db_health()`, `DeterministicEngine.get_course_skills()`, `LLMOrchestrator.embed_text()`, `LLMOrchestrator.adapt_from_signal()`.
    - `_extract_completed_codes` is duplicated in `routes.py`, `course_service.py`, `deterministic_engine.py`, and `mastery_service.py`.
    - No `__init__.py` files under `backend/app/`, and no `tests/conftest.py` (tests import helpers directly from `tests.test_orchestration_and_api`).
    - `.codeStructure.txt` remains outdated relative to the current repository.

### Resolved Since Previous Revision (`2026-12-20`)

- Alembic migrations implemented (`backend/alembic.ini`, `0001_learning_platform.py`).
- `docs/schema.md` updated to all 20 tables; `docs/API.md` added (49 paths / 54 operations).
- Real server-side graded MCQ diagnostic bank (21 questions) & practice engine (14 exercises) with hybrid AI generation.
- `ChatMessage.session_id` added with strict session isolation, CRUD endpoints, and graceful `503` on LLM failure.
- `GET /api/students/{id}/plan?version=<missing>` now returns `404` instead of regenerating.
- `DeterministicEngine.validate_plan()` now checks unknown/completed courses, semester parity, minor CGPA, `AND`/`OR` prereqs, `max_online_credits`, `excluded_pairs` from both `constraints` and `preferences`, per-semester weekly hours, duplicates, and mastered-skill warnings.
- Non-admin onboarding can no longer self-certify verified evidence (`forced to self_declared`, weight `0.3`).
- `ResourceService.recommend_for_student()` now recognizes `preferences.formats`.
- Non-destructive versioned plan proposals with diffs and explicit accept/reject workflows via `AdaptationService`.
