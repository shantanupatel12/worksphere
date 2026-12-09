# WorkSphere — Progress Tracker

## Done
* **Day 1 (`54dd096`):** Neon PostgreSQL initial schema ([001_initial_schema.sql](apps/api/db/migrations/001_initial_schema.sql)), transactional migration runner ([migrate.mjs](apps/api/scripts/migrate.mjs)), `.gitignore`, and `.env.example`.
* **Day 2 (`a1c49ca`):** Express + TypeScript API foundation, `/health` & `/ready`, `002_refresh_tokens.sql`, auth endpoints (`/register`, `/login`, `/refresh` rotation + reuse detection, `/logout`, `/me`), and Vitest/Supertest tests.
* **Day 3 (`e1690dc`):** Multi-tenant isolation (`requireOrgMember`), RBAC (`platform_admin`, `owner`, `project_manager`, `member`, read-only `auditor`), organization/membership/activity endpoints, platform admin endpoints, and security tests.
* **Day 4 (`636a129`):** `003_notifications.sql`, Projects & Tasks APIs, `409 VERSION_CONFLICT` optimistic locking, database-backed notification jobs with unique `idempotency_key` + bounded retries, and automated tests.
* **Day 5–7 & Post-MVP Enhancements (`main`):** Responsive Next.js App Router UI (`/login`, `/register`, `/platform`, `/dashboard`, `/projects`, `/tasks`), Playwright E2E, OpenAPI/Swagger + Postman collection, GitHub Actions CI, Render + Vercel live deployments, and Task Comments (`004_task_comments.sql`).
* **FastAPI Analytics Express Integration & `/analytics` Dashboard (`feat/analytics-express-integration`):**
  * Express endpoint `GET /api/v1/organizations/:orgId/analytics/summary` with JWT auth, `requireOrgMember`, 10,000-task limit check (`422 ANALYTICS_TASK_LIMIT_EXCEEDED`), server-to-server `X-Service-Key`, Zod upstream validation, configurable timeout (`ANALYTICS_SERVICE_TIMEOUT_MS`), safe HTTP error mapping (`502`/`503`/`504`), and assignee display enrichment.
  * Next.js `/analytics` page ([analytics/page.tsx](apps/web/src/app/analytics/page.tsx) and [AnalyticsView.tsx](apps/web/src/components/AnalyticsView.tsx)) displaying total/completed/overdue tasks, completion percentage, project health, status/priority distributions, and team workload (including `Unassigned`), with loading, empty, error, and retry states.
  * Verified checks: API `tsc --noEmit` & `tsc` passed; API Vitest `36/36` passed (`7/7` files, incl. `10/10` in `tests/analytics.test.ts` with mocked FastAPI `fetch`); Web `tsc --noEmit` & `next build` (`11/11` routes) passed; Web Vitest `14/14` passed (`2/2` files, incl. `5/5` in `tests/analytics.test.ts`); FastAPI Python `pytest` `7/7` passed.
* **Assessment 05 Python Streaming Export Processing (`feat/python-export-processing`):**
  * Built reusable FastAPI-independent CSV & NDJSON export processing package ([export_processor.py](services/analytics/app/export_processor.py), [app/__init__.py](services/analytics/app/__init__.py)), reusing `StreamingSummaryAccumulator` ([processor.py](services/analytics/app/processor.py)), plus bounded-memory row validation, documented overdue/productivity metrics, streaming CSV/NDJSON/JSON reports, [samples/](services/analytics/samples/), and `POST /api/v1/analytics/process-export` ([main.py](services/analytics/app/main.py)).
  * Verified Python `pytest` **`13/13` passed** (`7` existing analytics + `6` export-processing tests) and `benchmark.py` (`50,000` CSV rows in `5235.29 ms` at `716.81 KiB` peak traced memory; `50,000` NDJSON rows in `5064.54 ms` at `568.61 KiB` peak).

## Known Limitations
* `tasks` does not store `completed_at`, so `avgCycleTimeHours` stays `null` rather than being invented.
* Organizations with `> 10,000` tasks receive `422 ANALYTICS_TASK_LIMIT_EXCEEDED` instead of truncated analytics.
* Render free-tier analytics cold starts (30–50s) can trigger `504 ANALYTICS_TIMEOUT` under the default `10000` ms timeout unless `ANALYTICS_SERVICE_TIMEOUT_MS` is raised (max `60000` ms) or the service is warm.
* FastAPI's `/api/v1/analytics/export.csv` endpoint is not yet proxied via Express or exposed in the UI.
* Remaining incomplete areas from `BRIEF.md` (external integrations, Docker/Compose, Redis/BullMQ/WebSockets, teams/milestones/subtasks/invitations/attachments, incident-response drills) remain documented in [README.md](README.md).

## Run Commands
```powershell
# Database migrations & verification (apps/api)
npm --prefix apps/api run db:migrate
npm --prefix apps/api run db:verify

# Backend API (http://localhost:4000)
npm --prefix apps/api run dev
npm --prefix apps/api run typecheck
npm --prefix apps/api run build
npm --prefix apps/api test

# Frontend Web App (http://localhost:3000)
npm --prefix apps/web run dev
npm --prefix apps/web run typecheck
npm --prefix apps/web test
npm --prefix apps/web run build

# FastAPI Analytics Service (http://localhost:8000)
.\services\analytics\.venv\Scripts\python.exe -m pytest -c services\analytics\pyproject.toml services\analytics\tests -v
```
