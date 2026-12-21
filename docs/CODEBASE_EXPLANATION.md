# PathfinderAI Codebase Explanation

> Fact-based documentation generated directly from the repository state at `d:\PROJECTS\PathfinderAI`. Only implemented code, configuration, data, and tests are documented below; gaps, mismatches, and outdated docs are called out explicitly.

---

## 1. Project Overview

**PathfinderAI** is a **backend-only** Python/FastAPI service (version `0.2.0` in `app/main.py`) that provides personalized academic and skill planning for college students. It combines:

- **Deterministic academic rules and scoring** (weighted skill proficiency averages, goal-based skill gap calculation, prerequisite and minor-CGPA eligibility filtering, and semester credit/conflict/hour validation).
- **Retrieval-Augmented Generation (RAG)** backed by PostgreSQL + `pgvector` embeddings (with an automatic keyword/filter fallback when running on non-PostgreSQL databases such as SQLite or when no embeddings exist).
- **LLM orchestration via LiteLLM** to synthesize schema-validated, multi-semester learning plans (with a retry/validation loop), adapt plans from incoming assessment/quiz signals, and run persistent multi-turn academic buddy chat.
- **JWT authentication & role-based access control** (`student` / `admin`) with Argon2 password hashing, database-backed refresh token rotation/revocation, ownership checks, and per-route rate limiting.

> **Note:** Although `.codeStructure.txt` and `docs/PROMPT.md` reference a React/Vite `frontend/`, `Dockerfile`, `docker-compose.yml`, and `README.md`, **none of those exist in the repository**. Only `backend/`, `docs/`, `.gitignore`, and `.codeStructure.txt` are present.

### Tech Stack

| Layer | Technology / Library | Source |
| :--- | :--- | :--- |
| Web Framework | FastAPI `0.115.0`, Uvicorn `0.30.6` (`[standard]`) | `backend/requirements.txt` |
| Validation & Config | Pydantic `2.9.2`, `pydantic-settings` `2.5.2`, `email-validator>=2.2.0`, `python-dotenv` `1.0.1` | `backend/requirements.txt` |
| Database & ORM | PostgreSQL (via `psycopg2-binary` `2.9.9`), SQLAlchemy `2.0.35`, `pgvector` `0.3.5` | `backend/requirements.txt` |
| Migrations (listed, unused) | `alembic>=1.13.0` (no `alembic.ini` or migrations folder exists) | `backend/requirements.txt` |
| LLM & Embeddings | LiteLLM `1.48.0` (default chat model `openai/gpt-4o-mini`, embedding model `text-embedding-3-small`) | `backend/requirements.txt`, `config.py` |
| Auth & Security | `PyJWT>=2.9.0` (HS256), `pwdlib[argon2]>=0.2.1`, `slowapi>=0.1.9` | `backend/requirements.txt` |
| Testing | `pytest` (`8.3.5` observed in local environment), FastAPI `TestClient`, in-memory SQLite | `backend/pytest.ini`, `backend/tests/` |

### High-Level Architecture & Data Flow

```text
                           HTTP Client (JSON / Bearer JWT)
                                          │
                                          ▼
  ┌────────────────────────────────────────────────────────────────────────────┐
  │ FastAPI App  (backend/app/main.py: create_app)                             │
  │  • SlowAPIMiddleware (rate limiting)                                       │
  │  • CORSMiddleware (settings.cors_origins)                                  │
  │  • HTTP request-logging middleware (X-Request-ID, JSON logs, latency)      │
  │  • Centralized exception handlers (HTTP, 422 validation, 500 catch-all)    │
  └─────────────────────┬────────────────────────────────┬─────────────────────┘
                        │                                │
                        ▼                                ▼
         /api/auth/* (api/auth.py)          /api/* (api/routes.py)
         • register, login, refresh         • /health (public)
         • logout, me                       • /students/onboard (auth)
                        │                   • /students/{id}/* (owner or admin)
                        │                   • /chat/{id} (owner or admin)
                        │                   • /admin/* (admin only)
                        │                                │
                        ▼                                ▼
            AuthService (auth_service.py)   ┌────────────┴────────────┐
            • pwdlib Argon2 hashing         │                         │
            • PyJWT access/refresh tokens   ▼                         ▼
            • RefreshToken rotation     DeterministicEngine      LLMOrchestrator
                        │               (deterministic_engine)   (llm_orchestrator)
                        │               • rules, proficiency,    • context builder
                        │                 gaps, prereqs,         • plan synthesis +
                        │                 plan validation          validation loop
                        │                   │                    • signal adaptation
                        │                   │                    • chat_turn
                        │                   │                         │
                        │                   │             ┌───────────┴──────────┐
                        │                   │             ▼                      ▼
                        │                   │        RAGEngine             LiteLLM API
                        │                   │     (rag_engine.py)       (completion() /
                        │                   │     • pgvector <=>         embedding())
                        │                   │       cosine search
                        │                   │     • SQLite/no-embed
                        │                   │       keyword fallback
                        ▼                   ▼             ▼
                  ┌─────────────────────────────────────────────┐
                  │ SQLAlchemy ORM  (models/db_models.py)       │
                  │ PostgreSQL + pgvector  (or SQLite in tests) │
                  └─────────────────────────────────────────────┘
```

---

## 2. Directory Structure

Generated/vendor directories (`.venv`, `__pycache__`, `.pytest_cache`, `.git`, etc.) are excluded.

```text
PathfinderAI/
├── .codeStructure.txt                 # Older planned full-stack tree snapshot (out of date vs. actual repo)
├── .gitignore                         # Ignores secrets (.env), Python artifacts, frontend builds, DB files, logs
├── docs/
│   ├── PROMPT.docx                    # Binary specification document (not inspected)
│   ├── PROMPT.md                      # Detailed prompt/spec for upgrading the PathfinderAI backend
│   └── schema.md                      # Mermaid ER diagram of original tables (omits users and refresh_tokens)
└── backend/
    ├── .env                           # Local runtime environment file (gitignored; values intentionally not read)
    ├── .env.example                   # Template listing DATABASE_URL, LiteLLM, auth, CORS, and env variables
    ├── pytest.ini                     # Configures pythonpath=. and disables zarr plugin (-p no:zarr)
    ├── requirements.txt               # Pinned and lower-bounded Python dependencies
    ├── app/                           # Implicit namespace package (no __init__.py files anywhere in app/)
    │   ├── main.py                    # FastAPI app factory, lifespan startup, logging, middleware, error handlers
    │   ├── api/
    │   │   ├── auth.py                # /api/auth/* routes (register, login, refresh, logout, me)
    │   │   └── routes.py              # /api/* routes (health, onboarding, diagnostic, plans, signals, chat, admin)
    │   ├── core/
    │   │   ├── config.py              # Pydantic BaseSettings loader, production security checks, CORS parsing
    │   │   ├── database.py            # SQLAlchemy engine, SessionLocal, Base, init_db, check_db_health, get_db
    │   │   ├── dependencies.py        # FastAPI auth/authz dependencies (get_current_user, require_admin, ownership)
    │   │   ├── limiter.py             # Shared SlowAPI Limiter instance keyed by client IP
    │   │   └── security.py            # Argon2 password hashing, SHA-256 token hashing, JWT encode/decode helpers
    │   ├── models/
    │   │   ├── db_models.py           # 12 SQLAlchemy ORM models (6 static catalog/rule + 6 dynamic user/student)
    │   │   └── schemas.py             # Pydantic request/response schemas for auth and domain endpoints
    │   └── services/
    │       ├── auth_service.py        # Registration, login, refresh token rotation, logout, user serialization
    │       ├── deterministic_engine.py# Weighted proficiency, skill gap calc, prereq eligibility, plan validation
    │       ├── llm_orchestrator.py    # Plan generation retry loop, signal adaptation, multi-turn chat via LiteLLM
    │       ├── rag_engine.py          # Knowledge-base embedding indexing, pgvector retrieval, keyword fallback
    │       └── seed_loader.py         # Idempotent/force-reset JSON seed loader and optional RAG indexing trigger
    ├── data/
    │   ├── courses.json               # Seed skills (7) and courses (6) with prerequisites and skill coverage maps
    │   ├── profiles.json              # Seed student profile (S1024, Aarav Sharma) and initial skill evidence
    │   ├── resources.json             # Seed open learning resources (4: MIT OCW, NeetCode, NPTEL)
    │   └── rules.json                 # Seed academic rules (3: max credits, minor CGPA, max online credits)
    └── tests/
        ├── test_auth_and_security.py  # Argon2, prod config, auth lifecycle, RBAC/ownership, health, rate limiting
        ├── test_deterministic_engine.py # Unit tests for weighted proficiency, gaps, prereqs, and plan validation
        ├── test_end_to_end_flow.py    # Mocked-LLM flow: v1 plan -> high/low signals (v2/v3) -> multi-turn chat
        ├── test_orchestration_and_api.py # Shared SQLite test app builder + mocked plan generation test
        └── test_rag_engine.py         # Fallback course/resource retrieval, skill coverage, mocked embeddings
```

---

## 3. Entry Points & Execution Flow

### Application Startup (`backend/app/main.py`)

Importing `app.main` triggers:

1. `app.core.config` instantiates global `settings = Settings()`, reading `.env` and validating security settings (`_validate_security`). In non-production environments, if `SECRET_KEY` is empty, a random 48-byte URL-safe key is generated and a warning is logged.
2. `app.core.database` creates the SQLAlchemy `engine`, `SessionLocal`, and `Base` using `settings.DATABASE_URL`. (For `sqlite` URLs, `check_same_thread=False` is set instead of `pool_pre_ping=True`.)
3. `app.core.limiter` creates the global `limiter = Limiter(key_func=get_remote_address, enabled=settings.RATE_LIMIT_ENABLED)`.
4. `_configure_logging()` attaches a JSON-formatted stdout `StreamHandler` at `INFO` level if the root logger has no handlers yet.
5. `create_app()` constructs the `FastAPI` instance with `lifespan`, registers `SlowAPIMiddleware` and `RateLimitExceeded` handler, adds `CORSMiddleware`, registers the HTTP request-logging middleware (assigns/propagates `X-Request-ID`, logs method/path/status/duration_ms), installs centralized exception handlers, and includes `auth_router` and `api_router`.

When Uvicorn runs the ASGI `lifespan` startup hook:

1. `init_db()` runs `CREATE EXTENSION IF NOT EXISTS vector` (PostgreSQL only) and `Base.metadata.create_all(bind=engine)`.
2. Opens a `SessionLocal()` session and runs `load_seed_data(db, force_reset=False)`.
   - If the `courses` table is empty, loads `rules.json`, `courses.json`, `resources.json`, and `profiles.json` from `settings.SEED_DATA_DIR`, commits, and calls `index_rag_if_configured(db, force_reembed=False)`.
   - If already seeded, it still calls `index_rag_if_configured(db, force_reembed=False)` (which invokes `RAGEngine.index_knowledge_base()` if `settings.LLM_API_KEY` is set).
3. If `settings.LLM_API_KEY` is truthy, `lifespan` calls `RAGEngine(db).index_knowledge_base()` again (wrapped in `try/except`, logging a warning on failure). Already-embedded rows are skipped (`embedding IS NULL`).
4. Closes the startup DB session.

### Typical Request Traces

#### A. Authenticated Plan Generation (`POST /api/students/{student_id}/plan/generate`)

1. **Middleware**: `SlowAPIMiddleware` checks rate limit (`settings.AI_RATE_LIMIT`, default `20/minute` per IP); `CORSMiddleware` handles CORS; logging middleware attaches `request.state.request_id`.
2. **Auth & Authorization (`core/dependencies.py`)**:
   - `get_current_user` extracts the `Bearer` token, calls `decode_token(..., expected_type="access")`, loads `User` by `sub`, verifies existence and `is_active`.
   - `get_authorized_student` fetches `Student` by `student_id`. Non-admin users receive `403` for both another student's ID and non-existent IDs (to prevent student ID enumeration); admins receive `404` if missing.
3. **Orchestration (`services/llm_orchestrator.py`)**:
   - `LLMOrchestrator(db).generate_validated_plan(student, reason)` calls `_build_student_context(student)`:
     - `DeterministicEngine.compute_skill_proficiencies(student_id)` aggregates `StudentSkillEvidence` as a reliability-weighted average.
     - `DeterministicEngine.compute_skill_gaps(student, proficiencies)` compares scores against `GOAL_TARGET_SKILLS`.
     - `DeterministicEngine.get_eligible_courses(student, completed_codes)` filters `courses` by completed courses, minor CGPA rule, and prerequisites.
     - `RAGEngine.retrieve_courses(...)` ranks eligible courses (`top_k=12`) via `pgvector` cosine similarity (PostgreSQL with embeddings) or keyword overlap fallback.
     - `RAGEngine.retrieve_resources(...)` ranks resources (`top_k=15`) filtered by gap `skill_id`s and sorted with preference boost (PostgreSQL path).
     - `RAGEngine.get_skill_coverage_for_courses(...)` attaches skill coverage mappings.
   - Retry loop (up to `max_validation_attempts=3`):
     - Calls LiteLLM `completion()` (`json_mode=True`, `temperature=0.2`, `timeout=45`, internal `max_retries=2`).
     - Validates JSON against `GeneratedPlanPayload`.
     - Calls `DeterministicEngine.validate_plan(...)` on extracted `institute_course` items and summed `hours_per_week`.
     - Stops on `is_valid=True`; otherwise feeds violations back into the next prompt.
   - Marks existing active `LearningPlan` rows for the student `is_active=False`, assigns `version = latest.version + 1`, persists the new `LearningPlan` (including `validation`, `gaps_snapshot`, and `rag_metadata` inside `plan_payload`), and commits.
4. **Response**: Returns `{student_id, version, created_reason, plan_payload}` with `X-Request-ID` header.

#### B. Adaptation from Signal (`POST /api/students/{student_id}/signals`)

1. Authorized via `get_authorized_student` and rate-limited by `AI_RATE_LIMIT`.
2. `LLMOrchestrator.adapt_from_signal(...)` updates `student.target_goal` if `new_target_goal` differs, appends a new `StudentSkillEvidence` row with clamped score `[0.0, 100.0]` and `reliability_weight=1.0`, commits, then calls `generate_validated_plan(...)` with signal-specific instructions (skip redundant intro items when `score >= 85`, add targeted practice when `score < 50`).

#### C. Multi-Turn Buddy Chat (`POST /api/chat/{student_id}`)

1. Authorized via `get_authorized_student` and rate-limited by `AI_RATE_LIMIT`.
2. `LLMOrchestrator.chat_turn(...)` fetches the active `LearningPlan`, last 8 `ChatMessage` rows for `student_id`, current proficiencies/gaps, and top 5 RAG resources.
3. Builds a system prompt embedding `Persistent Student State` JSON, appends chat history and the new user message, and calls LiteLLM `completion()` (`json_mode=False`, `temperature=0.3`).
4. Persists both `user` and `assistant` `ChatMessage` rows and commits.
5. Route returns `student_id`, `session_id`, `reply` (`{"session_id": ..., "reply": ...}`), and up to 20 `recent_messages` ordered oldest-to-newest.

#### D. Auth Token Lifecycle (`/api/auth/*`)

- `POST /register`: Normalizes email (strip + lowercase), rejects duplicates (`409`), hashes password with Argon2, creates `User` with hardcoded `role="student"`, persists SHA-256 hash + `jti` of refresh token in `refresh_tokens`, returns `{user, tokens}` (`201`).
- `POST /login`: Verifies email/password (`401` on mismatch) and `is_active` (`403` if inactive), issues new access/refresh pair.
- `POST /refresh`: Decodes JWT requiring `type=="refresh"`, verifies matching non-revoked, non-expired `RefreshToken` row and SHA-256 hash, marks old row `revoked=True`, and issues a new pair (token rotation).
- `POST /logout`: Requires valid access token. Revokes the specified `refresh_token` if provided, or **all** active refresh tokens for `current_user` if omitted.
- `GET /me`: Returns serialized `UserResponse` including linked `student_id` (if any).

---

## 4. Core Modules & Key Files

### Configuration, Database & Security (`backend/app/core/`)

| File | Key Symbols | Purpose & Behavior |
| :--- | :--- | :--- |
| `config.py` | `Settings`, `settings` | Reads `.env` (case-sensitive, ignores extras). Defines DB URL, LiteLLM settings, `SEED_DATA_DIR`, JWT/secret settings, CORS origins, and rate limits. `_validate_security` enforces `SECRET_KEY` length >= 32 and non-wildcard explicit origins when `ENVIRONMENT=production`; generates an ephemeral key in dev/non-prod when unset. |
| `database.py` | `engine`, `SessionLocal`, `Base`, `init_db()`, `check_db_health()`, `get_db()` | Sets up SQLAlchemy engine/session. `init_db()` enables `pgvector` extension on PostgreSQL and calls `Base.metadata.create_all()`. `get_db()` yields a request-scoped session. `check_db_health()` is currently unused. |
| `security.py` | `hash_password()`, `verify_password()`, `hash_token()`, `create_access_token()`, `create_refresh_token()`, `decode_token()` | Uses `pwdlib.PasswordHash.recommended()` (Argon2). Hashes refresh tokens with SHA-256 before DB storage. Encodes/decodes HS256 JWTs with `sub`, `role`, `type` (`access`/`refresh`), `jti`, `iat`, `exp`. |
| `dependencies.py` | `bearer_scheme`, `get_current_user()`, `require_admin()`, `get_authorized_student()` | FastAPI dependency chain enforcing Bearer auth, active user check, admin role check, and student ownership check (returning `403` to non-admins for missing IDs to avoid enumeration). |
| `limiter.py` | `limiter` | Instantiates `slowapi.Limiter` keyed by `get_remote_address` and controlled by `settings.RATE_LIMIT_ENABLED`. |

### API Routers (`backend/app/api/`)

| File | Prefix | Endpoints |
| :--- | :--- | :--- |
| `auth.py` | `/api/auth` | `POST /register` (201, rate-limited), `POST /login` (rate-limited), `POST /refresh` (rate-limited), `POST /logout` (auth), `GET /me` (auth) |
| `routes.py` | `/api` | `GET /health` (public), `POST /students/onboard` (auth, 201), `GET /students/{student_id}/diagnostic` (owner/admin), `POST /students/{student_id}/diagnostic/submit` (owner/admin, AI rate limit), `GET /students/{student_id}/plan?version=...` (owner/admin), `POST /students/{student_id}/plan/generate?reason=...` (owner/admin, AI rate limit), `POST /students/{student_id}/signals` (owner/admin, AI rate limit), `POST /chat/{student_id}` (owner/admin, AI rate limit), `GET /admin/students/{student_id}` (admin), `PUT /admin/students/{student_id}` (admin), `POST /admin/reset` (admin) |

Key helper functions in `routes.py`:
- `_get_student_or_404(db, student_id)`: Used only by admin routes.
- `_extract_completed_codes(student)`: Accepts both `{"code": "CS101", ...}` dicts (as in `profiles.json`) and plain strings (as in API schemas).

### Services (`backend/app/services/`)

| File | Key Class / Functions | Inputs / Outputs & Dependencies |
| :--- | :--- | :--- |
| `auth_service.py` | `AuthService` (`register`, `login`, `refresh`, `logout`), `normalize_email`, `serialize_user`, `_issue_tokens` | Manages `User` and `RefreshToken` rows via SQLAlchemy; uses `core/security.py` and `core/config.py`. |
| `deterministic_engine.py` | `GOAL_TARGET_SKILLS`, `DeterministicEngine` (`get_rules_map`, `compute_skill_proficiencies`, `compute_skill_gaps`, `get_eligible_courses`, `validate_plan`, `get_course_skills`) | Pure SQLAlchemy rule engine with no LLM calls. Computes weighted proficiency averages (`sum(score * w) / sum(w)`), gaps against hardcoded goal target scores (`SDE`, `Higher_Studies`, `UPSC`, `Startup`), prerequisite & minor-CGPA eligibility, and plan violations (`max_credits_per_sem`, `excluded_pairs`, `weekly_hours_available`). |
| `rag_engine.py` | `RAGEngine` (`embed_texts`, `embed_query`, `index_knowledge_base`, `retrieve_courses`, `retrieve_resources`, `get_skill_coverage_for_courses`) | Uses LiteLLM `embedding()` to populate `courses.embedding` and `learning_resources.embedding`. On PostgreSQL when embeddings exist, executes raw SQL cosine distance (`embedding <=> CAST(:qvec AS vector)`). Otherwise falls back to term-overlap scoring (courses) or `skill_id` filtering (resources), returning `similarity: None`. |
| `llm_orchestrator.py` | `PlannedItem`, `SemesterPlan`, `GeneratedPlanPayload`, `LLMOrchestrator` (`_call_llm`, `embed_text`, `_build_student_context`, `generate_validated_plan`, `adapt_from_signal`, `chat_turn`) | Coordinates `DeterministicEngine`, `RAGEngine`, and LiteLLM `completion()`. Validates generated plan JSON with Pydantic (`mismatches_and_tradeoffs` coerces `None`/string/list to `list[str]`) and retries up to `max_validation_attempts` (default 3) using validation feedback. Persists versioned `LearningPlan` and `ChatMessage` records. |
| `seed_loader.py` | `load_seed_data(db, force_reset=False)`, `index_rag_if_configured(db, force_reembed=False)` | Reads JSON files from `settings.SEED_DATA_DIR`. On `force_reset=True`, clears student/plan/chat/catalog/rule tables (preserving `users` and `refresh_tokens`). Calls `RAGEngine.index_knowledge_base()` if `settings.LLM_API_KEY` is configured. |

### Main Entrypoint (`backend/app/main.py`)

- `_StructuredLogFormatter` & `_configure_logging()`: JSON log output on stdout.
- `lifespan(app)`: DB init, seeding, startup RAG indexing.
- `register_exception_handlers(app)`: Normalizes `StarletteHTTPException`, `RequestValidationError` (422), and unhandled `Exception` (500) responses into `{"error": {"code", "message", ("details"), "request_id"}, "detail": ...}` without leaking stack traces or secrets.
- `create_app()` & `app`: Builds and exposes the ASGI app.

---

## 5. Data Layer & Schemas

### Database Tables & SQLAlchemy Models (`backend/app/models/db_models.py`)

Vector column dimension is read at import time via `EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "3072"))`.

#### Static / Reference Tables

| Table | Model | Primary Key | Key Columns & Relationships |
| :--- | :--- | :--- | :--- |
| `courses` | `Course` | `course_code` (`String(20)`) | `title`, `department`, `credits`, `course_type`, `mode` (default `"Offline"`), `syllabus_text`, `embedding` (`Vector(EMBEDDING_DIM)`, nullable), `semester_offered`. Has `prerequisites` and `skill_mappings` relationships. |
| `course_prerequisites` | `CoursePrerequisite` | `id` (auto int) | `course_code` (FK → `courses`), `prereq_course_code` (FK → `courses`), `logic_group` (default `"AND"`). Cascades on delete. |
| `skills` | `Skill` | `skill_id` (`String(50)`) | `name`, `category`, `description`. |
| `course_skill_map` | `CourseSkillMap` | `id` (auto int) | `course_code` (FK → `courses`), `skill_id` (FK → `skills`), `coverage_level` (default `"intermediate"`). Cascades on delete. |
| `academic_rules` | `AcademicRule` | `rule_id` (`String(50)`) | `rule_type`, `branch_scope` (default `"ALL"`), `threshold_value` (`Float`), `description`. |
| `learning_resources` | `LearningResource` | `resource_id` (`String(50)`) | `skill_id` (FK → `skills`), `title`, `source_type`, `url`, `estimated_hours` (default `5.0`), `difficulty` (default `"beginner"`), `embedding` (`Vector(EMBEDDING_DIM)`, nullable). |

#### Dynamic / User & State Tables

| Table | Model | Primary Key | Key Columns & Relationships |
| :--- | :--- | :--- | :--- |
| `users` | `User` | `user_id` (`String(50)`, `usr_<16hex>`) | `email` (unique, indexed), `password_hash`, `role` (default `"student"`), `is_active` (default `True`), `created_at`, `updated_at`. 1:1 `student`, 1:N `refresh_tokens`. |
| `refresh_tokens` | `RefreshToken` | `id` (auto int) | `user_id` (FK → `users`), `token_jti` (unique, indexed), `token_hash` (unique SHA-256), `expires_at`, `revoked` (default `False`), `revoked_at`, `created_at`. |
| `students` | `Student` | `student_id` (`String(50)`) | `user_id` (FK → `users`, `SET NULL`, unique, nullable), `name`, `branch`, `current_year`, `current_semester`, `cgpa`, `completed_courses` (JSON), `target_goal`, `declared_interests` (JSON), `weekly_hours_available` (default `10.0`), `constraints` (JSON), `preferences` (JSON). |
| `student_skill_evidence` | `StudentSkillEvidence` | `evidence_id` (auto int) | `student_id` (FK → `students`), `skill_id` (FK → `skills`), `proficiency_score`, `source_type`, `reliability_weight`, `updated_at`. |
| `learning_plans` | `LearningPlan` | `plan_id` (auto int) | `student_id` (FK → `students`), `version` (default `1`), `is_active` (default `True`), `plan_payload` (JSON), `created_reason`, `created_at`. |
| `chat_messages` | `ChatMessage` | `id` (auto int) | `student_id` (FK → `students`), `role`, `content`, `created_at`. (No `session_id` column.) |

> **Schema Doc Drift:** `docs/schema.md` documents the original 10 tables but omits `users`, `refresh_tokens`, and `students.user_id`.

### Pydantic Schemas

**API Request/Response Schemas (`backend/app/models/schemas.py`):**
- Auth: `RegisterRequest` (`email: EmailStr`, `password` length 8–128), `LoginRequest`, `RefreshTokenRequest`, `LogoutRequest` (optional `refresh_token`), `TokenResponse`, `UserResponse` (`from_attributes=True`), `AuthResponse`.
- Onboarding/Diagnostic: `InitialSkillInput` (`proficiency_score` 0–100, default `source_type="self_declared"`), `OnboardStudentRequest` (`current_year` 1–5, `current_semester` 1–10, `cgpa` 0–10, `completed_courses: list[str]`, `weekly_hours_available > 0`), `DiagnosticAnswer` (`score` 0–100), `DiagnosticSubmitRequest`.
- Adaptation/Chat/Admin: `SignalRequest` (`score` 0–100, default `signal_type="quiz_score"`, optional `new_target_goal`/`notes`), `ChatRequest` (optional `session_id`, `message` min length 1), `AdminStudentUpdateRequest` (all optional fields + `replan: bool = True`).

**LLM Output Schemas (`backend/app/services/llm_orchestrator.py`):**
- `PlannedItem`: `item_type`, `code_or_id`, `title`, `credits` (default 0), `hours_per_week` (default 0.0), `rationale`.
- `SemesterPlan`: `semester_label`, `items: list[PlannedItem]`.
- `GeneratedPlanPayload`: `goal_summary`, `readiness_notes`, `mismatches_and_tradeoffs: list[str]` (coerced by validator), `semesters: list[SemesterPlan]`.

### Migrations & State Management

- **No Alembic migrations exist** even though `alembic>=1.13.0` is listed in `requirements.txt`. Tables are created on startup via `Base.metadata.create_all(bind=engine)` in `init_db()`, which does not alter existing table columns when models change.
- **Seed data** lives in `backend/data/*.json` and is loaded once when `courses` is empty, or re-loaded via `POST /api/admin/reset` (`force_reset=True`).
- **Plan versioning** is append-only: generating a new plan sets `is_active=False` on prior plans for that student and inserts `version = max_version + 1` with `is_active=True`.

---

## 6. Configuration & Environment

All settings except `EMBEDDING_DIM` are managed via `Settings` in `backend/app/core/config.py` (loads `backend/.env` relative to the working directory when run from `backend/`). Secret values from `backend/.env` were intentionally **not** read or copied.

| Variable | Default (`config.py`) | In `.env.example` | Purpose / Notes |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://postgres:postgres@db:5432/pathfinder_ai` | Yes | SQLAlchemy connection string (supports `postgresql://` and `sqlite://`). |
| `LLM_MODEL` | `openai/gpt-4o-mini` | Yes | LiteLLM model identifier used by `completion()`. |
| `LLM_API_KEY` | `""` | Yes | Provider API key. When empty, startup/reset RAG indexing is skipped and `/api/health` reports `llm_status: "not_configured"`. |
| `LLM_API_BASE` | `None` | Yes | Optional custom base URL for OpenAI-compatible/LiteLLM gateways. |
| `EMBEDDING_MODEL` | `text-embedding-3-small` | Yes | LiteLLM embedding model identifier used by `RAGEngine.embed_texts()`. |
| `EMBEDDING_DIM` | `3072` (`os.getenv` in `db_models.py`) | **No** | pgvector column dimension. **Read directly via `os.getenv`, not `Settings`.** See Section 8. |
| `SEED_DATA_DIR` | `<backend>/data` | No | Directory containing `rules.json`, `courses.json`, `resources.json`, `profiles.json`. |
| `SECRET_KEY` | `""` (ephemeral in non-prod) | Yes | JWT HS256 signing secret. **Required (>= 32 chars) when `ENVIRONMENT=production`.** |
| `JWT_ALGORITHM` | `HS256` | No | Signing algorithm passed to `PyJWT`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | Yes | Access token TTL (must be >= 1). |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | Yes | Refresh token TTL (must be >= 1). |
| `FRONTEND_URL` | `http://localhost:3000` | Yes | Added to deduplicated CORS allowed origins. |
| `ALLOWED_ORIGINS` | `""` | Yes | Comma-separated CORS allowed origins. Wildcard `*` rejected in production. |
| `ENVIRONMENT` | `development` | Yes | Normalized lowercase. `production` enables strict `SECRET_KEY` and CORS validation. |
| `RATE_LIMIT_ENABLED` | `True` | No | Toggles SlowAPI rate limiting globally. |
| `LOGIN_RATE_LIMIT` | `10/minute` | No | Applied to `/api/auth/register`, `/login`, `/refresh`. |
| `AI_RATE_LIMIT` | `20/minute` | No | Applied to `/diagnostic/submit`, `/plan/generate`, `/signals`, `/chat/{student_id}`. |

### External Services & APIs

- **PostgreSQL + `pgvector` extension**: Primary relational store and cosine-similarity vector index.
- **LiteLLM-compatible LLM & Embedding Provider**: Called dynamically at runtime via `litellm.completion()` and `litellm.embedding()` using `LLM_MODEL`, `EMBEDDING_MODEL`, `LLM_API_KEY`, and optional `LLM_API_BASE`.
- **External URLs in seed data (`resources.json`)**: Informational reference links to MIT OCW, NeetCode, and NPTEL (not fetched by the backend).

---

## 7. Testing & Build

### Running Locally

There is no `Dockerfile`, `docker-compose.yml`, or build step (pure Python backend). From `backend/`:

```bash
pip install -r requirements.txt
cp .env.example .env   # then set DATABASE_URL, LLM_API_KEY, SECRET_KEY, etc.
uvicorn app.main:app --reload
```

> Make sure PostgreSQL (with `pgvector` installed) is running and reachable at `DATABASE_URL`, or point `DATABASE_URL` to a local SQLite URL for non-pgvector local checks. Because `Settings` reads `env_file=".env"` from the current working directory, run `uvicorn` from `backend/`.

### Test Structure & Execution

Configuration: `backend/pytest.ini` sets `pythonpath = .` and `addopts = -p no:zarr`.

Tests use in-memory SQLite databases and monkeypatched LiteLLM calls (`completion`, `embedding`), so they require neither PostgreSQL nor an API key:

| Test File | Tests | Scope |
| :--- | :--- | :--- |
| `tests/test_auth_and_security.py` | 9 | Argon2 hashing, production `Settings` validation, register/duplicate/login/me/refresh/logout rotation, expired tokens, inactive users, ownership/admin RBAC & enumeration protection, onboarding linkage, `/api/health` & 500 error masking, login rate limiting (429). |
| `tests/test_deterministic_engine.py` | 2 | Weighted proficiency & gap computation, prerequisite eligibility, conflicting pair detection, valid plan check. |
| `tests/test_end_to_end_flow.py` | 1 | Mocked-LLM API flow: generate v1 → high-score signal (v2) → low-score signal (v3) → multi-turn chat DB persistence. |
| `tests/test_orchestration_and_api.py` | 1 | Shared `_build_test_app_and_db()` / `_auth_headers()` / `_valid_plan_json()` helpers + health check and direct `LLMOrchestrator.generate_validated_plan()` test. |
| `tests/test_rag_engine.py` | 3 | Keyword fallback & `allowed_course_codes` filtering, resource retrieval & skill coverage map, empty/mocked `embed_texts()` & `embed_query()`. |

Run the test suite from `backend/`:

```bash
pytest -v
```

**Observed test results** (Python `3.11.5`, pytest `8.3.5` on Windows):
- Full suite (`pytest -v`): **16 passed in 40.00s**.
- Isolated run (`pytest tests/test_deterministic_engine.py -v`): **2 passed in 7.35s**.

---

## 8. Gotchas, Technical Debt & Potential Issues

1. **Skill ID mismatch (`dbms` / `linear_algebra` vs. `databases` / `linear_alg`)**:
   - `GOAL_TARGET_SKILLS` in `backend/app/services/deterministic_engine.py` uses `"dbms"` (for `SDE`) and `"linear_algebra"`, `"probability_stats"`, `"research_methods"`, `"polity_economics"`, `"analytical_writing"`, `"product_design"`, `"business_basics"`.
   - `backend/data/courses.json`, `resources.json`, and `profiles.json` use `"databases"` and `"linear_alg"`, and do not define the other six target skills. `routes.py` (`get_diagnostic_quiz` fallback list) also uses `"databases"`.
   - **Impact:** For `SDE`, `"dbms"` always shows up as a `65.0` unverified gap even with `"databases"` evidence, and RAG resource filtering by `gap_skill_ids` misses `RES03` (`skill_id="databases"`).

2. **`target_goal` free-text vs. enum keys**:
   - `profiles.json` sets `S1024.target_goal` to `"Software engineering role after graduation"`, whereas `GOAL_TARGET_SKILLS` only has keys `"SDE"`, `"Higher_Studies"`, `"UPSC"`, and `"Startup"`. It works only because `compute_skill_gaps()` falls back to `GOAL_TARGET_SKILLS["SDE"]`.

3. **`excluded_pairs` stored in `constraints` but read from `preferences`**:
   - `profiles.json` places `"excluded_pairs": [["MA201", "CS201"]]` inside `constraints`.
   - `DeterministicEngine.validate_plan()` reads `student.preferences.get("excluded_pairs", [])`.
   - **Impact:** `S1024`'s seeded conflict rule is silently ignored. (`test_deterministic_engine.py` places `excluded_pairs` under `preferences`, hiding this discrepancy.)

4. **Preferred format key mismatch (`formats` vs. `preferred_formats` / `format`)**:
   - `profiles.json` stores `preferences: {"formats": ["short videos", "hands-on coding problems"]}`.
   - `LLMOrchestrator._extract_preferred_formats()` only checks `prefs.get("preferred_formats")` and `prefs.get("format")`.
   - **Impact:** `S1024`'s format preference is never applied during RAG ranking.

5. **`EMBEDDING_DIM` default (3072) mismatches `EMBEDDING_MODEL` default (`text-embedding-3-small`)**:
   - `db_models.py` reads `os.getenv("EMBEDDING_DIM", "3072")` directly (bypassing `Settings` and absent from `.env.example`), creating `Vector(3072)` columns.
   - `config.py` and `.env.example` default `EMBEDDING_MODEL` to `text-embedding-3-small`, which outputs 1536-dimensional vectors by default (3072 is `text-embedding-3-large`). On PostgreSQL, indexing will fail unless `EMBEDDING_DIM` matches the model output dimension.

6. **Weekly hours validation sums across all semesters**:
   - In `LLMOrchestrator.generate_validated_plan()`, `total_hours += sum(it.hours_per_week for it in sem.items)` adds weekly hours across every semester in the plan and compares that grand total against `student.weekly_hours_available` (a single-week budget) inside `validate_plan()`. Multi-semester plans can trigger false violations.

7. **Incomplete rule & constraint enforcement in `DeterministicEngine`**:
   - `max_online_credits` (rule `R03`) is loaded into `get_rules_map()` but never checked by `validate_plan()`.
   - `CoursePrerequisite.logic_group` (e.g., `"OR"`) is ignored by `get_eligible_courses()`, which treats all prerequisites as strictly required (`AND`).
   - `validate_plan()` does **not** verify that LLM-recommended `institute_course` codes actually exist or belong to `eligible_courses` (prerequisites, minor CGPA, already completed, semester offered).
   - `Student.constraints` (`open_electives_remaining`, `credit_headroom_next_sem`) is never passed to `DeterministicEngine` or `LLMOrchestrator` (`_build_student_context` and `chat_turn` only include `preferences`).

8. **Invalid plans are still persisted after retry exhaustion**:
   - In `generate_validated_plan()`, if all `max_validation_attempts` return valid JSON that fails `validate_plan()`, the last plan is still saved as active (`is_active=True`) with `plan_payload["validation"]["is_valid"] = False` and its `violations` list.

9. **`GET /api/students/{student_id}/plan?version=<missing>` triggers plan generation instead of 404**:
   - In `routes.py`, `get_student_plan()` checks `if not plan:` after filtering by `version`. Requesting a non-existent version number silently runs the LLM to create a brand-new active plan instead of returning `404`.

10. **No admin bootstrap or user-to-seeded-student linking endpoint**:
    - `POST /api/auth/register` always creates `role="student"`. Seeded student `S1024` has `user_id=None`, and there is no API endpoint to create an admin account or link an existing `User` to an existing `Student`. `POST /api/admin/reset` resets `Student` and static tables but leaves `users` and `refresh_tokens` untouched.

11. **Chat `session_id` is not persisted**:
    - `ChatRequest` accepts `session_id` and `chat_turn()` echoes it back, but `ChatMessage` has no `session_id` column. All chat messages for a student share a single history scoped only by `student_id`.

12. **Placeholder diagnostic quiz & self-reported high-weight scores**:
    - `GET /api/students/{student_id}/diagnostic` returns generic template prompts (`"Diagnostic check for '{skill_id}': rate or answer mastery check #{idx + 1}."`). `POST /diagnostic/submit` accepts numeric `score` directly from the client with no server-side answer grading and stores it at `reliability_weight=1.0`.

13. **Append-only `StudentSkillEvidence` & missing `skill_id` pre-checks**:
    - Repeated quiz/signal submissions append new rows rather than upserting or decaying old evidence, so early low scores permanently weigh into the average with `reliability_weight=1.0`.
    - `onboard_student`, `submit_diagnostic`, and `ingest_signal` do not validate that submitted `skill_id` values exist in `skills` before writing; on PostgreSQL with FK enforcement, invalid IDs raise an integrity error (`500`).

14. **Schema discrepancy in `completed_courses` and missing admin validation bounds**:
    - `profiles.json` stores `completed_courses` as `[{"code": "CS101", "grade": "B"}]`, while `OnboardStudentRequest` and `AdminStudentUpdateRequest` restrict it to `list[str]`.
    - `AdminStudentUpdateRequest` omits the `ge`/`le` bounds present on `OnboardStudentRequest` (e.g., for `cgpa`, `current_year`, `current_semester`, `weekly_hours_available`).

15. **Unused code, duplicate startup work & test helper coupling**:
    - Unused dependency: `alembic>=1.13.0` (no migration setup).
    - Unused helpers: `database.check_db_health()`, `DeterministicEngine.get_course_skills()`, `LLMOrchestrator.embed_text()`.
    - Duplicate startup indexing: `lifespan` in `main.py` calls `load_seed_data()` (which already calls `index_rag_if_configured()`), and then immediately calls `RAGEngine(db).index_knowledge_base()` a second time when `LLM_API_KEY` is set.
    - No `__init__.py` files exist under `backend/app/` (relies on Python implicit namespace packages).
    - No `tests/conftest.py`: `test_auth_and_security.py` and `test_end_to_end_flow.py` import fixtures/helpers directly from `tests.test_orchestration_and_api`.
    - `_build_test_app_and_db()` does not attach `SlowAPIMiddleware` or `register_exception_handlers(app)` by default (`test_auth_and_security.py` manually calls `register_exception_handlers(app)` in its error-handling test).
    - Outdated project metadata files: `.codeStructure.txt` and `docs/schema.md` do not match the current repository layout and auth tables.
