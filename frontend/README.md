# PathfinderAI Frontend

Next.js (App Router + TypeScript strict) frontend for the PathfinderAI FastAPI backend, following the **Academic Cartography** design system (dark-first Obsidian with a high-contrast Light Companion).

## Prerequisites
- Node.js 20+ (tested on Node `v24.18.0`, npm `11.16.0`)
- Running PathfinderAI FastAPI backend on `http://localhost:8000` with CORS allowing `http://localhost:3000`

## Setup

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables
| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | FastAPI backend base URL (no trailing slash) |

## Auth & Session Model (Option A)
- **Access token:** Stored in JS memory only (never written to `localStorage` or `sessionStorage`).
- **Refresh token:** Stored in `sessionStorage` (tab-scoped, rotated via single-flight `POST /api/auth/refresh` on `401`, cleared on tab close or logout).
- **Logout / Account Switch:** Calls `POST /api/auth/logout`, clears tokens, and clears all TanStack Query caches.
- **Route Guards:** Client-side UX guards (`RouteGuard`) redirect based on role and `student_id`. The backend enforces real authorization.

## Verification Commands
```powershell
npm run typecheck
npm run lint
npm run test
npm run build
```

## Docs
- Verified backend contract: [`docs/api-contract.md`](docs/api-contract.md)
- Phase implementation log: [`docs/implementation-log.md`](docs/implementation-log.md)
