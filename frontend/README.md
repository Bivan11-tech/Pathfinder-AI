# PathfinderAI Frontend

Next.js 15 (App Router + TypeScript strict) frontend for the PathfinderAI FastAPI backend (`49 paths / 54 operations`), following the **Academic Cartography** design system (dark-first Obsidian `#0A0A0B` with a high-contrast Light Companion `#F6F5F2`).

## Prerequisites
- Node.js 20+ (verified on Node `v24.18.0`, npm `11.16.0`)
- Running PathfinderAI FastAPI backend on `http://localhost:8000`
- Backend CORS allowing `http://localhost:3000` (`FRONTEND_URL=http://localhost:3000`, `ALLOWED_ORIGINS=http://localhost:3000`)

## Local Setup

```powershell
# 1. Start backend (separate terminal)
cd backend
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# 2. Start frontend
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables
| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | FastAPI backend base URL (no trailing slash). |

### Creating an Admin Account for Testing
The backend seed loader creates **no** rows in `users`. To test `/admin/*`, register an account normally via `/register`, then promote `users.role = 'admin'` in PostgreSQL.

## Auth & Security Model (Option A)
- **Access token:** Stored in JS memory only (never written to Web Storage).
- **Refresh token:** Stored in `sessionStorage` (tab-scoped, rotated via single-flight `POST /api/auth/refresh` on `401`, cleared on tab close or logout).
- **Logout / Account Switch:** Calls `POST /api/auth/logout`, clears tokens + diagnostic drafts, and executes `queryClient.clear()`.
- **Route Guards:** Client-side `RouteGuard` redirects by role and `student_id` for UX only — the backend enforces real authorization.
- **XSS Hygiene:** Zero `dangerouslySetInnerHTML`, zero `rehype-raw` (`SafeMarkdown` uses `react-markdown` + `remark-gfm`), and external links validated to `http:` / `https:` only (`rel="noopener noreferrer"`).
- **Admin Isolation:** Admin endpoints (`api.admin.*`) and answer keys are imported exclusively inside `src/components/features/admin/*` and `src/app/(admin)/*`.

## Routes Implemented
- **Public:** `/`, `/courses`, `/courses/[courseCode]`, `/resources`, `/resources/[resourceId]`, `/login`, `/register`
- **Onboarding:** `/onboarding` (4-step wizard, `string[]` completed courses, `self_declared (0.3)` notice)
- **Student App:** `/dashboard`, `/diagnostic`, `/diagnostic/[attemptId]`, `/practice`, `/practice/[exerciseId]`, `/mastery`, `/mastery/[skillId]`, `/plan`, `/chat`, `/profile`
- **Admin Console (`role === "admin"`):** `/admin`, `/admin/diagnostics`, `/admin/practice`, `/admin/students`

## Verification Commands
```powershell
npm run typecheck
npm run lint
npm run test
npm run build
```

## Production Deployment Checklist
- Set `NEXT_PUBLIC_API_URL` to your HTTPS FastAPI origin.
- Configure backend `ENVIRONMENT=production`, strong `SECRET_KEY` (>=32 chars), and explicit `ALLOWED_ORIGINS`/`FRONTEND_URL` (no `*`).
- Add `Content-Security-Policy` headers at the edge/reverse proxy.
- Consider proposing backend CORS `expose_headers` (`X-Request-ID`, `Retry-After`) and `slowapi` `headers_enabled=True` so browsers can read exact rate-limit cooldown headers.

## Documentation
- Verified backend API contract & audit: [`docs/api-contract.md`](docs/api-contract.md)
- Phase-by-phase engineering log: [`docs/implementation-log.md`](docs/implementation-log.md)
