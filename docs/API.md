# PathfinderAI Backend API Documentation

FastAPI backend powering the learning loop **Assess → Personalise → Learn → Practise → Adapt → Demonstrate Mastery**, ready for Next.js + TypeScript integration.

- **OpenAPI / Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Total endpoints:** 49 paths / 54 operations

---

## Local Setup & Migrations

### 1. Install Dependencies
```bash
cd backend
python -m pip install -r requirements.txt
```

### 2. Configure Environment
Copy `.env.example` to `.env` and set values (never commit `.env`):
```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/pathfinder_ai
LLM_MODEL=openai/gpt-4o-mini
LLM_API_KEY=your_api_key_here
LLM_API_BASE=
EMBEDDING_MODEL=text-embedding-3-small
SECRET_KEY=<at-least-32-random-characters>
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
FRONTEND_URL=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:3000
ENVIRONMENT=development
```
> In `production`, startup fails fast if `SECRET_KEY` is shorter than 32 characters or if `ALLOWED_ORIGINS`/`FRONTEND_URL` contains `*`.

### 3. Apply Database Migrations
```bash
cd backend
alembic upgrade head
```

### 4. Start Server
```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

### 5. Run Tests
```bash
cd backend
python -m pytest -v
```

---

## Authentication & Authorization

- Passwords hashed with **Argon2** (`pwdlib[argon2]`).
- Access and refresh tokens signed with **JWT** (`PyJWT`). Refresh tokens are stored as SHA-256 hashes in `refresh_tokens`, rotated on `/refresh`, and revoked on `/logout`.
- Attach access tokens as: `Authorization: Bearer <access_token>`.
- Roles: `student` and `admin`.
- Every `/api/students/{student_id}/*` and `/api/chat/{student_id}/*` route enforces ownership (`403` if a student requests another or non-existent `student_id`).
- All `/api/admin/*` routes require `role == "admin"` (`403` for students).

---

## Endpoint Reference

### System & Health
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Live DB `SELECT 1` connectivity check and LLM config status (no secrets). |

### Authentication (`/api/auth`)
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public (rate-limited) | Create a `student` account and issue token pair (`201`). |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate email/password and issue token pair. |
| `POST` | `/api/auth/refresh` | Public (rate-limited) | Rotate refresh token and issue new access/refresh pair. |
| `POST` | `/api/auth/logout` | Bearer | Revoke current refresh token (or all active tokens if omitted). |
| `GET` | `/api/auth/me` | Bearer | Return authenticated user profile & linked `student_id`. |

**Example — `POST /api/auth/register`:**
```json
// Request
{ "email": "student@example.edu", "password": "StrongPassword123!" }

// Response (201)
{
  "user": {
    "user_id": "usr_...",
    "email": "student@example.edu",
    "role": "student",
    "is_active": true,
    "student_id": null,
    "created_at": "2026-12-24T00:00:00+00:00"
  },
  "tokens": {
    "access_token": "<jwt>",
    "refresh_token": "<jwt>",
    "token_type": "bearer",
    "expires_in": 1800
  }
}
```

### Onboarding, Dashboard & Profile
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/students/onboard` | Bearer | Create & link a student profile (non-admin `initial_skills` are always stored as `self_declared`, weight `0.3`). |
| `GET` | `/api/students/{student_id}/dashboard` | Owner/Admin | Real DB-aggregated dashboard (zero fabricated streaks/hours/scores). |
| `GET` | `/api/students/{student_id}/profile` | Owner/Admin | Fetch student academic profile & preferences. |
| `PUT` | `/api/students/{student_id}/profile` | Owner/Admin (rate-limited) | Update profile fields; optional `replan: true` replans only when plan-impacting fields change. |

### Diagnostics (Hybrid Bank + Server-Side Scoring)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/students/{student_id}/diagnostic` | Owner/Admin | Start `DiagnosticAttempt` with gap-prioritized MCQs (`skill_id`, `difficulty`, `limit`). **Never returns `correct_answer` or `explanation`.** |
| `POST` | `/api/students/{student_id}/diagnostic/submit` | Owner/Admin (rate-limited) | Score answers strictly on server, save `DiagnosticResponse` + verified `StudentSkillEvidence` + `SkillMasterySnapshot`, and trigger roadmap generation (graceful fallback if LLM unavailable). |
| `GET` | `/api/students/{student_id}/diagnostic/history` | Owner/Admin | List past attempts with overall and skill-wise scores. |
| `GET` | `/api/students/{student_id}/diagnostic/{attempt_id}` | Owner/Admin | Fetch attempt details (`correct_answer`/`explanation` shown only once `submitted`). |
| `POST` | `/api/admin/diagnostics/generate` | Admin (rate-limited) | Generate validated MCQs via LiteLLM (Gemini/OpenAI/etc.) and store in `diagnostic_questions`. |
| `GET` | `/api/admin/diagnostics/questions` | Admin | List/filter full question bank including answer key for review. |
| `PATCH` | `/api/admin/diagnostics/questions/{question_id}` | Admin | Review, edit, or activate/deactivate questions. |

**Example — `POST /api/students/S1024/diagnostic/submit`:**
```json
// Request
{
  "attempt_id": "diag_abc123",
  "answers": [
    { "question_id": "dq_dsa_01", "submitted_answer": "O(log n)", "time_taken_seconds": 14 }
  ]
}
```

### Courses & Learning Resources
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/courses` | Public | Search (`q`), filter (`department`, `course_type`, `credits`, `semester`, `skill_id`), sort, paginate. |
| `GET` | `/api/courses/{course_code}` | Public | Full course details including prerequisites & skills covered. |
| `GET` | `/api/courses/{course_code}/skills` | Public | Skill mappings for a course. |
| `GET` | `/api/students/{student_id}/eligible-courses` | Owner/Admin | Eligible courses respecting prerequisites (`AND`/`OR`), completed courses, semester offering, and Minor CGPA cap. |
| `GET` | `/api/resources` | Public | Search (`q`), filter (`skill_id`, `difficulty`, `source_type`), sort, paginate. |
| `GET` | `/api/resources/{resource_id}` | Public | Single resource metadata with skill name. |
| `GET` | `/api/students/{student_id}/recommended-resources` | Owner/Admin | RAG-powered recommendations (`RAGEngine`) with generated `rationale`. |

### Learning Activities & Progress
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/students/{student_id}/activities` | Owner/Admin | Log `resource_opened`, `learning_started`, or `learning_completed` (`0–600 min`, `0–100%`). Does **not** create mastery evidence. |
| `GET` | `/api/students/{student_id}/activities` | Owner/Admin | List/filter activities with pagination. |
| `PUT` | `/api/students/{student_id}/activities/{activity_id}` | Owner/Admin | Update activity owned by student. |
| `GET` | `/api/students/{student_id}/progress` | Owner/Admin | Real DB progress aggregation (`by_skill`, `by_resource`, totals). |

### Practice Engine (Hybrid Bank, No Code Execution)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/students/{student_id}/practice` | Owner/Admin | Gap-prioritized MCQ/objective exercises (`expected_answer` hidden). |
| `GET` | `/api/practice/{exercise_id}` | Public | Single active exercise (`expected_answer` & explanation hidden). |
| `POST` | `/api/students/{student_id}/practice/{exercise_id}/submit` | Owner/Admin (rate-limited) | Server-side grading, incrementing `attempt_number`, `StudentSkillEvidence` (`weight=0.7`), and `SkillMasterySnapshot`. Rejects unsupported `coding` execution (`400`). |
| `GET` | `/api/students/{student_id}/practice/history` | Owner/Admin | Attempt history with scores and feedback. |
| `POST` | `/api/admin/practice/generate` | Admin (rate-limited) | Generate validated MCQ/objective exercises via LiteLLM and store in `practice_exercises`. |
| `GET` | `/api/admin/practice/exercises` | Admin | List/filter exercises including `expected_answer` for curation. |
| `PATCH` | `/api/admin/practice/exercises/{exercise_id}` | Admin | Edit or activate/deactivate exercises. |

### Mastery & Evidence Analytics
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/students/{student_id}/mastery` | Owner/Admin | Overview with proficiency, confidence, mastery level, source breakdown, completed-course separation, and next actions. |
| `GET` | `/api/students/{student_id}/mastery/{skill_id}` | Owner/Admin | Single-skill mastery detail, raw evidence rows, recent results, and snapshot history. |
| `GET` | `/api/students/{student_id}/evidence` | Owner/Admin | Paginated raw `StudentSkillEvidence` (`skill_id`, `source_type`, `verified_only`). |

### Learning Plans & Adaptation
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/students/{student_id}/plan` | Owner/Admin | Fetch active (or `?version=`) plan plus version summaries. |
| `POST` | `/api/students/{student_id}/plan/generate` | Owner/Admin (rate-limited) | Generate deterministically validated plan (first plan activates; subsequent plans default to `proposed`). |
| `POST` | `/api/students/{student_id}/signals` | Owner/Admin (rate-limited) | Trigger adaptation from performance/goal/activity signal; creates `proposed` version with `adaptation_metadata` unless `auto_accept: true`. |
| `GET` | `/api/students/{student_id}/plan/history` | Owner/Admin | Full version history with statuses, `parent_version`, and `adaptation_metadata`. |
| `GET` | `/api/students/{student_id}/plan/compare/{version_a}/{version_b}` | Owner/Admin | Structured item diff (`added`, `removed`, `modified`) and `goal_summary_changed`. |
| `POST` | `/api/students/{student_id}/plan/{version}/accept` | Owner/Admin | Promote version to `active` (`accepted_at` set) and mark prior active `superseded`. |
| `POST` | `/api/students/{student_id}/plan/{version}/reject` | Owner/Admin | Mark proposed version `rejected` without touching active plan. |

### AI Learning Buddy Chat
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/chat/{student_id}` | Owner/Admin (rate-limited) | Send message in `session_id` (auto-generated if omitted). Strictly isolated by `(student_id, session_id)`. Returns `503` gracefully if LLM unavailable. |
| `GET` | `/api/chat/{student_id}/sessions` | Owner/Admin | List student's sessions with message counts, timestamps, and preview. |
| `GET` | `/api/chat/{student_id}/sessions/{session_id}` | Owner/Admin | Fetch full ordered session history (`404` if missing). |
| `DELETE` | `/api/chat/{student_id}/sessions/{session_id}` | Owner/Admin | Delete all messages in a session (`404` if missing). |

### Feedback
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/students/{student_id}/feedback` | Owner/Admin | Submit rating (`1–5`) and optional comment for `roadmap_recommendation`, `learning_resource`, `ai_buddy`, or `practice_question` (`201`). |
| `GET` | `/api/students/{student_id}/feedback` | Owner/Admin | List/filter submitted feedback with pagination. |

### Admin
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/admin/students/{student_id}` | Admin | Inspect any student's profile, proficiencies, and gaps. |
| `PUT` | `/api/admin/students/{student_id}` | Admin | Update any student's profile/constraints with optional `replan`. |
| `POST` | `/api/admin/reset` | Admin | Reset seed catalog/domain data (preserves `users` and `refresh_tokens`). |

---

## Remaining Limitations & Notes

1. **No arbitrary code execution:** Practice grading supports `mcq` and `objective` exercises only. An extensible `ExerciseEvaluator` interface is in place for a future sandboxed runner.
2. **No streaming chat responses:** `POST /api/chat/{student_id}` returns standard JSON responses.
3. **Embedding dimension alignment:** `db_models.py` and Alembic migration default `EMBEDDING_DIM` to `3072` (matching existing schema expectations), whereas `EMBEDDING_MODEL` defaults to `text-embedding-3-small` (1536 dims). Set `EMBEDDING_DIM=1536` (or switch `EMBEDDING_MODEL` to a 3072-dim model) before indexing on PostgreSQL.
4. **Legacy skill ID aliases:** `GOAL_TARGET_SKILLS` in `deterministic_engine.py` still retains `dbms` and `linear_algebra` keys; newer services transparently alias them to seeded `databases` and `linear_alg` IDs.
5. **In-memory rate limiting:** `slowapi` uses in-memory storage per process; configure a Redis backend for multi-worker production deployments.
6. **Live PostgreSQL verification:** Automated tests run against SQLite (with `Vector` compiled to `TEXT` and Alembic batch mode). Run `alembic upgrade head` against your target PostgreSQL + `pgvector` instance during staging deployment.
