# WorkSphere — Progress Tracker

## Done
* **Day 1 (`54dd096`):** Neon PostgreSQL initial schema ([001_initial_schema.sql](apps/api/db/migrations/001_initial_schema.sql)), transactional migration runner ([migrate.mjs](apps/api/scripts/migrate.mjs)), `.gitignore`, and `.env.example`.
* **Day 2 (`a1c49ca`):** Express + TypeScript API foundation, `/health` & `/ready`, `002_refresh_tokens.sql`, auth endpoints (`/register`, `/login`, `/refresh` rotation + reuse detection, `/logout`, `/me`), and Vitest/Supertest tests.
* **Day 3 (`e1690dc`):** Multi-tenant isolation (`requireOrgMember`), RBAC (`platform_admin`, `owner`, `project_manager`, `member`, read-only `auditor`), organization/membership/activity endpoints, platform admin endpoints, and security tests.
* **Day 4 (`636a129`):** `003_notifications.sql`, Projects & Tasks APIs, `409 VERSION_CONFLICT` optimistic locking, database-backed notification jobs with unique `idempotency_key` + bounded retries, and automated tests (`17/17` passed at Day 4 commit).
* **Day 5 (development checkpoint in `apps/web/` — not yet end-to-end verified):**
  * Day 5 frontend implemented (`/login`, `/register`, `/platform`, `/dashboard`, `/projects`, `/tasks` with `409` reload recovery, and separate `apps/web/.env.example` / `.env.local`).
  * Frontend typecheck (`tsc --noEmit`) passed.
  * Frontend tests (`vitest run` with mocked `fetch`): `5/5` passed.
  * Frontend production build (`next build`): passed (`10/10` static routes).

## Current Verification Limitations & Blockers
* **Backend regression:** Blocked by external Neon DNS **`RCODE_REFUSED`** (`getaddrinfo ENOTFOUND ep-tiny-cherry-bdo4m3qq-pooler.c-8.us-east-2.aws.neon.tech`); `14/17` DB-dependent tests could not reach Neon during the Day 5 rerun (`apps/api` code is unchanged since `636a129`, and `apps/api` `tsc --noEmit` passed).
* **Live browser E2E:** Pending (no live browser/Express/Neon integration run yet).
* **Resolved build/test tooling notes:** Windows Application Control blocked `@rollup/rollup-win32-x64-msvc` `4.70.0` in `apps/web` (resolved via `"overrides": { "rollup": "4.69.3" }` in `apps/web/package.json`). `*.tsbuildinfo` added to `.gitignore`.

## Pending
* Re-run `apps/api` test suite once Neon DNS resolves.
* **Day 6 (not started):** Small FastAPI analytics service + `pytest`, Playwright E2E test, OpenAPI/Swagger + `postman_collection.json`, GitHub Actions CI, and free deployment (Vercel + Render + Neon).
* **Day 7 (not started):** Final full test & bug-fix pass, architecture/ER diagrams, honest `README.md` status table, and demo practice.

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
npm --prefix apps/web run build
npm --prefix apps/web test
```
