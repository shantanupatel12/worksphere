# WorkSphere

Multi-tenant project management and workflow automation platform built for the **WorkSphere** technical assessment ([BRIEF.md](BRIEF.md), [PLAN.md](PLAN.md)).

> **Honest Scope Notice:** WorkSphere was built on a 7-day, \$0 free-tier schedule. Core multi-tenant workflows, authentication, RBAC, task optimistic concurrency (`409`), DB-backed idempotent notifications, Next.js App Router UI, FastAPI streaming analytics, OpenAPI/Postman docs, and GitHub Actions CI are implemented and locally verified. Live Render/Vercel deployment, a demo seed script, and several advanced modules from [BRIEF.md](BRIEF.md) remain **Partial** or **Not Implemented** (see the [15-Assessment Status Table](#10-honest-assessment-status-table-all-15-areas)).

---

## 1. Project Overview & Implemented Features

WorkSphere isolates multiple organizations (tenants) inside a shared PostgreSQL database so each company sees only its own members, projects, tasks, activity logs, and notifications.

### Implemented Core Capabilities
* **Authentication & Session Security (`apps/api`):** Sign up, login, `crypto.scrypt` password hashing (`timingSafeEqual`), short-lived JWT access tokens (`900s`), SHA-256 hashed refresh-token rotation with family revocation on token reuse, and DB-backed logout revocation.
* **Multi-Tenant Isolation & RBAC (`apps/api`):**
  * **Platform Administrator (`platform_admin`):** Separate system-level role on `users.platform_role` (`GET /api/v1/platform/organizations`, `PATCH /api/v1/platform/organizations/:orgId/status`). Cannot access organization-scoped data without an explicit membership row.
  * **Organization Roles (`memberships.role`):** `owner`, `project_manager`, `member`, and strictly read-only `auditor`, all resolved server-side from PostgreSQL.
* **Projects, Tasks & Optimistic Concurrency (`apps/api`):** Versioned REST APIs (`/api/v1/organizations/:orgId/...`) with pagination/filtering, Zod validation, transactional `activity_logs`, safe member removal (atomically unassigns same-tenant tasks and increments task versions inside the deletion transaction), and `tasks.version` optimistic locking returning **HTTP `409 VERSION_CONFLICT`** instead of silent overwrites.
* **Idempotent Notification Jobs (`apps/api`):** PostgreSQL-backed `notification_jobs` queue using unique `idempotency_key`, `FOR UPDATE SKIP LOCKED` claiming, bounded `max_attempts` retries, and `ON CONFLICT (idempotency_key) DO NOTHING` delivery into `notifications`.
* **Next.js App Router Frontend (`apps/web`):** Responsive Tailwind UI with `/login`, `/register`, `/platform` (`platform_admin`), `/dashboard`, `/projects`, and `/tasks` (including `409 VERSION_CONFLICT` recovery banner + **Reload Latest Task**), single-flight `401` token refresh, and role-aware controls.
* **Python FastAPI Analytics Service (`services/analytics`):** Standalone service with `/health`, fail-closed `/ready` + `hmac.compare_digest` `X-Service-Key` verification, Pydantic validation, single-pass streaming aggregation, and streaming CSV export (`/api/v1/analytics/summary`, `/api/v1/analytics/export.csv`).
* **Docs & CI:** OpenAPI 3.0.3 JSON + Swagger UI (`/api/v1/openapi.json`, `/api/v1/docs/`), [Postman collection](docs/postman_collection.json), [GitHub Actions CI](.github/workflows/ci.yml), and [Render blueprint](render.yaml).

---

## 2. Technology Stack & Repository Structure

| Layer | Technology | Location |
| --- | --- | --- |
| **Database** | PostgreSQL 18.7 (Neon free tier) | `apps/api/db/migrations/` |
| **Core Backend API** | Node.js, Express 4, TypeScript (`NodeNext`), `pg`, Zod, `jsonwebtoken` | `apps/api/` |
| **Frontend Web App** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Zod | `apps/web/` |
| **Analytics Service** | Python 3, FastAPI, Pydantic v2, Uvicorn, HTTPX, pytest | `services/analytics/` |
| **Testing** | Vitest, Supertest, Playwright (Chromium), pytest | `apps/api/tests/`, `apps/web/tests/`, `apps/web/e2e/`, `services/analytics/tests/` |
| **API Docs** | OpenAPI 3.0.3 (`swagger-ui-express`), FastAPI `/docs`, Postman v2.1 | `apps/api/src/docs/`, `docs/postman_collection.json` |
| **CI / Hosting Config** | GitHub Actions, Render Blueprint (`render.yaml`), Vercel (`apps/web`) | `.github/workflows/ci.yml`, `render.yaml` |

```text
WorkSphere-Project/
├── .github/workflows/ci.yml           # CI for Express API (Postgres 16 service), Web, and FastAPI
├── apps/
│   ├── api/                           # Express + TypeScript REST API & SQL migrations (001-003)
│   │   ├── db/migrations/             # 001_initial_schema.sql, 002_refresh_tokens.sql, 003_notifications.sql
│   │   ├── scripts/migrate.mjs        # Transactional SQL migration runner & table verifier
│   │   ├── src/                       # config, db, docs, middleware, routes, controllers, services, repositories, validation
│   │   └── tests/                     # 5 Vitest + Supertest integration test suites (19 tests)
│   └── web/                           # Next.js 15 App Router frontend
│       ├── e2e/worksphere.spec.ts     # Playwright browser E2E test
│       ├── src/                       # app pages, components, lib (api/session/permissions), types
│       └── tests/frontend.test.ts     # Vitest unit tests (5 tests)
├── docs/postman_collection.json       # Postman v2.1 collection
├── services/analytics/                # Standalone Python FastAPI analytics service + pytest + benchmark
├── .env.example                       # Root backend environment template
└── render.yaml                        # Free-tier Render deployment blueprint (not yet deployed)
```

---

## 3. Architecture, Database ER & Request Data-Flow Diagrams

### System Architecture
```mermaid
flowchart LR
    Browser["Browser User"] --> Web["Next.js App Router (apps/web :3000)"]
    Web -->|"REST + Bearer JWT"| Api["Express Core API (apps/api :4000)"]
    Api -->|"pg Pool + SQL Transactions"| Neon["Neon PostgreSQL (neondb)"]
    Api -->|"DB-backed Worker (FOR UPDATE SKIP LOCKED)"| Neon
    Client["Admin / API Client (X-Service-Key)"] --> Analytics["FastAPI Analytics (services/analytics :8000)"]
```
*(Note: `services/analytics` runs as an independent service; `apps/api` does not yet proxy requests to it or connect it to Neon.)*

### Database Entity-Relationship Diagram
```mermaid
erDiagram
    organizations ||--o{ memberships : has
    users ||--o{ memberships : holds
    users ||--o{ refresh_tokens : owns
    organizations ||--o{ projects : owns
    organizations ||--o{ tasks : owns
    projects ||--o{ tasks : contains
    organizations ||--o{ activity_logs : records
    organizations ||--o{ notification_jobs : queues
    tasks ||--o{ notification_jobs : triggers
    notification_jobs ||--o| notifications : delivers
    organizations ||--o{ notifications : owns
    tasks ||--o{ notifications : references
```

### Request / Data-Flow: Concurrent Task Update (`409`) & Idempotent Notification
```mermaid
sequenceDiagram
    participant U1 as User 1 Browser
    participant U2 as User 2 Browser
    participant API as Express API
    participant DB as Neon PostgreSQL

    U1->>API: PATCH /api/v1/organizations/:orgId/tasks/:id (version=1, status=in_progress, assignedTo=memberId)
    U2->>API: PATCH /api/v1/organizations/:orgId/tasks/:id (version=1, status=done)
    API->>DB: BEGIN + SELECT ... FOR UPDATE (row lock)
    DB-->>API: version=1 matches U1
    API->>DB: UPDATE version=2 + INSERT activity_logs + INSERT notification_jobs (idempotency_key) + COMMIT
    API-->>U1: 200 OK (version=2)
    API->>DB: U2 checks row (now version=2 != 1) -> ROLLBACK
    API-->>U2: 409 VERSION_CONFLICT (currentVersion=2)
    U2->>API: Click "Reload Latest Task" -> GET /api/v1/organizations/:orgId/tasks/:id
    API-->>U2: 200 OK (latest data, version=2)
```

---

## 4. Local Setup (Windows PowerShell)

### Prerequisites
* **Node.js** `22+` (verified locally on `v26.14.0` and `npm 11.21.3`)
* **Python** `3.12+` (verified locally on `3.15.2`)
* **Git** (`2.56.1`)
* A free **Neon** PostgreSQL database (`neondb`)

> **Windows Note:** In PowerShell 5.1, use `;` instead of `&&` between commands. If Windows Application Control blocks `pip.exe`, use `python -m pip` inside your virtual environment instead.

### Install Dependencies
```powershell
# 1. Express API dependencies
npm --prefix apps/api install

# 2. Next.js frontend dependencies
npm --prefix apps/web install

# 3. Python FastAPI analytics virtual environment
python -m venv services\analytics\.venv
.\services\analytics\.venv\Scripts\python.exe -m pip install -r services\analytics\requirements.txt
```

*(Optional for browser E2E tests: `.\apps\web\node_modules\.bin\playwright.cmd install chromium`)*

---

## 5. Environment Variable Setup (Never Commit Real Secrets)

Copy each `.env.example` file to its local ignored env file and fill in real local values. `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `node_modules/`, `.venv/`, `.next/`, `dist/`, and `*.tsbuildinfo`.

### 1. Root `.env` (used by Express API & migration scripts)
Copy [.env.example](.env.example) to `.env`:
```powershell
Copy-Item .env.example .env
```
Variables in `.env.example`:
* `DATABASE_URL` — Neon PostgreSQL connection string (`postgresql://neondb_owner:...@.../neondb?sslmode=require`)
* `PORT` — API port (default `4000`)
* `NODE_ENV` — `development` | `test` | `production`
* `CORS_ORIGIN` — Allowed frontend origin(s), comma-separated (default `http://localhost:3000`)
* `JWT_ACCESS_SECRET` — Random secret (`>= 32` characters, must differ from refresh secret)
* `JWT_REFRESH_SECRET` — Separate random secret (`>= 32` characters)
* `ANALYTICS_SERVICE_URL` / `ANALYTICS_SERVICE_KEY` — Reserved placeholders for future API-to-analytics wiring

### 2. Frontend `apps/web/.env.local`
Copy [apps/web/.env.example](apps/web/.env.example) to `apps/web/.env.local`:
```powershell
Copy-Item apps\web\.env.example apps\web\.env.local
```
* `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` *(Never place private secrets or DB URLs in `NEXT_PUBLIC_*` variables.)*

### 3. Analytics `services/analytics/.env` (optional for local dev)
See [services/analytics/.env.example](services/analytics/.env.example):
* `ANALYTICS_ENV=development` *(Only set `development`/`local` locally; production defaults to failing closed with HTTP `503` unless `ANALYTICS_SERVICE_KEY` is explicitly set.)*
* `ANALYTICS_SERVICE_KEY` — Shared service key for `X-Service-Key`
* `PORT` — Analytics port (default `8000`)

---

## 6. Database Migration Instructions

SQL migrations live in [apps/api/db/migrations/](apps/api/db/migrations/) and are applied transactionally by [migrate.mjs](apps/api/scripts/migrate.mjs) (`schema_migrations` tracks applied files):
1. `001_initial_schema.sql` — `organizations`, `users`, `memberships`, `projects`, `tasks`, `activity_logs`, `notification_jobs`
2. `002_refresh_tokens.sql` — `refresh_tokens`
3. `003_notifications.sql` — `notifications`

```powershell
# Apply pending migrations and verify all 9 tables
npm --prefix apps/api run db:migrate

# Verify tables without modifying schema
npm --prefix apps/api run db:verify

# Seed demo organization and accounts (requires SEED_DEMO_PASSWORD >= 12 chars in .env; blocked when NODE_ENV=production)
npm --prefix apps/api run db:seed
```

### Demo Seed Accounts (`npm --prefix apps/api run db:seed`)
The idempotent [seed.mjs](apps/api/scripts/seed.mjs) script seeds **Acme Demo Workspace** (`slug: acme-demo`), 3 sample projects, 5 sample tasks, sample activity/notification records, and 5 synthetic accounts using whatever password you set in `SEED_DEMO_PASSWORD` in `.env`:
* `admin@worksphere.demo` — `platform_admin` (platform-level role, intentionally no organization membership)
* `owner@worksphere.demo` — `owner` in `acme-demo`
* `pm@worksphere.demo` — `project_manager` in `acme-demo`
* `member@worksphere.demo` — `member` in `acme-demo`
* `auditor@worksphere.demo` — `auditor` in `acme-demo` (read-only)

---

## 7. Running the Services Locally

Open three terminals from the repository root:

```powershell
# Terminal 1 — Express API (http://localhost:4000)
npm --prefix apps/api run dev

# Terminal 2 — Next.js Web App (http://localhost:3000)
npm --prefix apps/web run dev

# Terminal 3 — FastAPI Analytics Service (http://localhost:8000; startup command not yet verified through a live daemon run — service verified via pytest and benchmark.py)
$env:ANALYTICS_ENV="development"
.\services\analytics\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir services\analytics --host 0.0.0.0 --port 8000
```

---

## 8. Testing Commands & Verified Test Coverage

### Commands
```powershell
# Backend API (typecheck, build, integration tests against DATABASE_URL)
npm --prefix apps/api run typecheck
npm --prefix apps/api run build
npm --prefix apps/api test

# Frontend Web App (typecheck, Vitest unit tests, prerequisite production builds, Playwright E2E)
npm --prefix apps/web run typecheck
npm --prefix apps/web test
# Playwright E2E starts both built production servers (apps/api and apps/web):
npm --prefix apps/api run build
npm --prefix apps/web run build
npm --prefix apps/web run e2e

# Python Analytics (pytest + streaming benchmark)
.\services\analytics\.venv\Scripts\python.exe -m pytest -c services\analytics\pyproject.toml services\analytics\tests -v
$env:PYTHONPATH="services\analytics"; .\services\analytics\.venv\Scripts\python.exe services\analytics\benchmark.py
```

### Verified Local Test Coverage
* **Express API (`npm --prefix apps/api test`):** **5 files, 19 / 19 tests passed** against Neon (`typecheck` & `tsc` passed):
  * `tests/health.test.ts` (`3/3`): `/health`, `/ready` (Neon), `/api/v1/openapi.json` & `/api/v1/docs/`
  * `tests/auth.test.ts` (`6/6`): registration, duplicate email `409`, Zod `400`, login failures `401`, refresh-token rotation + family reuse revocation, logout + `/me`
  * `tests/tenant.test.ts` (`4/4`): unauthenticated `401`, cross-tenant isolation `403`/`404`, `owner`/`project_manager`/`member`/read-only `auditor` permissions, `platform_admin` separation + org suspension
  * `tests/projectsTasks.test.ts` (`4/4`): role permissions, cross-tenant project/task/assignee blocking, concurrent/stale `409 VERSION_CONFLICT`, and transactional task unassignment on member removal
  * `tests/notifications.test.ts` (`2/2`): `idempotency_key` deduplication, failed-attempt retry → single notification, `max_attempts` stop
* **Next.js Frontend (`apps/web`):**
  * `npm --prefix apps/web test`: **1 file, 5 / 5 unit tests passed** (mocked `fetch` — RBAC helpers, single-flight `401` refresh deduplication, session clearing, `409` error extraction, Zod schemas)
  * `npm --prefix apps/web run build`: **Passed** (`10/10` static routes; `tsc --noEmit` passed)
  * `npm --prefix apps/web run e2e`: **1 / 1 Playwright test passed** (`worksphere.spec.ts` against live local Express + Next.js + Neon)
* **FastAPI Analytics (`services/analytics`):**
  * `pytest`: **7 / 7 tests passed** (`/health`, `/ready`, fail-closed production `503`, explicit local dev, `401` key check, `422` validation, summary metrics, streaming CSV + 5,000-item generator)
  * `benchmark.py`: Streamed **25,000 tasks in 163.60 ms** (sample input/output in [sample_input.json](services/analytics/sample_input.json) & [sample_output.json](services/analytics/sample_output.json))

---

## 9. API Documentation & Postman Collection

* **Express OpenAPI / Swagger:**
  * JSON Spec: `GET http://localhost:4000/api/v1/openapi.json`
  * Swagger UI: `http://localhost:4000/api/v1/docs/`
* **FastAPI OpenAPI / Swagger:**
  * JSON Spec: `GET http://localhost:8000/openapi.json`
  * Swagger UI: `http://localhost:8000/docs`
* **Postman Collection:** Import [docs/postman_collection.json](docs/postman_collection.json) (covers Health/Docs, Auth, Organizations & Members, Projects, Tasks, Notifications, Platform Admin, and FastAPI Analytics; `analyticsServiceKey` defaults to `""` so no secret is embedded).

---

## 10. Honest Assessment Status Table (All 15 Areas)

No assessment is labeled **Complete** unless it satisfies all requirements in [BRIEF.md](BRIEF.md).

| # | Assessment Area | Status | What Is Implemented vs. Missing |
| --- | --- | --- | --- |
| **01** | Frontend architecture | **Partial** | Responsive Next.js App Router, role-aware pages (`/login`, `/register`, `/platform`, `/dashboard`, `/projects`, `/tasks`), `409` recovery, protected routes. *Missing:* subtasks/comments/attachments/workflow-rules UI and React Testing Library component tests. |
| **02** | Express core API | **Partial** | Versioned layered API for auth, orgs, memberships, projects, tasks, notifications, activity logs, and platform admin. *Missing:* email invitations, teams, milestones, subtasks, comments, attachments, rate limiting. |
| **03** | PostgreSQL model | **Partial** | Normalized tables, FKs, composite tenant FKs, unique constraints, indexes, transactional migrations (`001`–`003`). *Missing:* `comments` & `attachments` tables and repeatable seed script. |
| **04** | Auth | **Partial** | `scrypt` hashing, short-lived access JWT, refresh-token rotation + reuse detection, DB logout revocation, RBAC & tenant isolation verified by tests. *Missing:* brute-force rate limiting on auth routes. |
| **05** | Python processing | **Partial** | Streaming generator processor & CSV export (`processor.py`), sample I/O, and 25k-task benchmark. *Missing:* direct Neon DB export integration and full dataset cycle-time/productivity report suite. |
| **06** | FastAPI analytics | **Partial** | Standalone service with `/health`, fail-closed `/ready`, `X-Service-Key`, Pydantic validation, `pytest` suite. *Missing:* Express-to-FastAPI proxy integration and live UI analytics view. |
| **07** | Real-time & queues | **Partial** | DB-backed `notification_jobs` queue with `idempotency_key`, `FOR UPDATE SKIP LOCKED`, bounded retries, and `notifications`. *Missing:* Redis, BullMQ, WebSockets live updates, dead-letter recovery UI. |
| **08** | Integrations | **Not Implemented** | External email, S3/R2 object storage, calendar sync, webhook signature verification, and sandbox payments are not implemented. |
| **09** | Docker | **Not Implemented** | Intentionally skipped per [PLAN.md](PLAN.md) in favor of Neon + direct local Node/Python runs (see justification below). |
| **10** | Git collaboration | **Partial** | Clean incremental daily commits on `main` plus merged feature-branch PR #1 (`fix/member-removal` -> `ab5156c`). *Missing:* `CODEOWNERS`, branch protection enforcement, and multi-reviewer approvals in solo development. |
| **11** | CI/CD | **Partial** | [ci.yml](.github/workflows/ci.yml) runs `api` (against a separate PostgreSQL 16 test service, `postgres:16-alpine`, while the configured Neon database is PostgreSQL 18.7), `web`, and `analytics` checks; **WorkSphere CI #4** for merge commit `ab5156c` succeeded on GitHub Actions. *Missing:* Playwright in CI, security scans, Docker builds, staging/prod deploy & rollback. |
| **12** | Testing | **Partial** | 19 API/DB tests, 5 frontend unit tests (mocked `fetch`), 1 Playwright E2E, 7 Python tests. *Missing:* React component tests, browser `409` E2E test, coverage reports, failure-drill tests. |
| **13** | API docs | **Partial** | Express OpenAPI/Swagger, FastAPI OpenAPI, Postman collection. *Missing:* secondary routes in `openapi.ts` (`/organizations/{orgId}`, `/members/{memberId}`, `/activity`, `/projects/{projectId}`), webhook/rate-limit docs, live Postman run. |
| **14** | Deployment | **Partial** | [render.yaml](render.yaml) created for free-tier Render + Vercel guide. *Missing:* actual live deployment URLs, custom domain, backups/restore verification, monitoring dashboards. |
| **15** | Incident response | **Not Implemented** | Formal failure-injection drills (DB latency, Redis outage, email failure) and RCA reports are not implemented. |

---

## 11. Deployment Architecture & Neon / Render / Vercel Choices

### Free-Tier Architecture (Configured, Not Yet Deployed)
* **Database:** **Neon** free PostgreSQL (`neondb`, migrations `001`–`003` already applied).
* **Backend APIs:** [render.yaml](render.yaml) defines two Render `plan: free` web services (`worksphere-api` using `npm ci --include=dev && npm run build` → `npm run start`, and `worksphere-analytics` using `uvicorn app.main:app`). Both expose `/health` and require setting `DATABASE_URL` and `CORS_ORIGIN` (`sync: false`) in Render Dashboard.
* **Frontend:** Deploy `apps/web` on **Vercel** (free tier) with Root Directory `apps/web` and `NEXT_PUBLIC_API_BASE_URL` pointing to the live `worksphere-api` HTTPS URL, then add the Vercel domain to `CORS_ORIGIN` on Render.
* **Current Status:** **Not deployed yet** — no live Render or Vercel URLs exist.

### Justification for Managed Free Tools Instead of Docker / Cloud VM (`BRIEF.md` §13)
Per [PLAN.md](PLAN.md), this build uses free managed services (**Neon**, **Render**, **Vercel**) instead of local Docker containers and a paid cloud VM because of the strict **7-day timeline** and **\$0 budget** constraint, prioritizing core multi-tenant data isolation, transactional integrity, optimistic concurrency, idempotent job retries, and automated testing first.

---

## 12. Known Limitations & Incomplete Features
* **No live deployed URLs yet:** Render and Vercel deployments have not been executed yet; Render free-tier services also sleep after ~15 minutes of inactivity (~30–50s cold start).
* **GitHub Actions CI scope:** Workflow `.github/workflows/ci.yml` was updated to Node 24-compatible action tags (`9080615`), and **WorkSphere CI #4** for merge commit `ab5156c` (PR #1, `fix/member-removal`) succeeded on GitHub Actions; however, Playwright E2E, security/dependency scans, Docker image builds, and automated deployment/rollback remain unimplemented in CI.
* **No demo seed script:** Demo accounts must currently be registered via the UI or `/api/v1/auth/register`.
* **No auth rate limiting:** Login, registration, and refresh endpoints lack brute-force rate limiting.
* **OpenAPI & E2E gaps:** `openapi.ts` omits 4 secondary route paths representing 7 HTTP operations (`/organizations/{orgId}` GET/PATCH, `/members/{memberId}` PATCH/DELETE, `/activity` GET, `/projects/{projectId}` GET/PATCH); `worksphere.spec.ts` leaves synthetic `e2e.*` test rows in Neon and does not yet exercise the `409` banner or `platform_admin` UI in a browser (those are covered by API integration tests and mocked frontend unit tests).
* **Frontend session & fetch notes:** Tokens are stored in `sessionStorage` (clears on tab close, not `HttpOnly` cookies); `tasks/page.tsx` performs one extra initial fetch on mount due to `newProjectId` in `loadTasksData` dependencies.
* **Deferred `BRIEF.md` scope:** External integrations (email/storage/calendar/payments), Docker/Compose, Redis/BullMQ/WebSockets, teams/milestones/subtasks/comments/attachments/invitations, and incident-response drills are not implemented.
