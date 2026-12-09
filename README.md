# WorkSphere

Multi-tenant project management and workflow automation platform built for the **WorkSphere** technical assessment ([BRIEF.md](BRIEF.md), [PLAN.md](PLAN.md)).

> **Honest Scope Notice:** WorkSphere was built on a 7-day, \$0 free-tier schedule. Core multi-tenant workflows, authentication, auth rate limiting, RBAC, task optimistic concurrency (`409`), DB-backed idempotent notifications with stale-job recovery, role-specific Next.js dashboards, idempotent demo seed script, FastAPI streaming analytics, expanded OpenAPI/Postman docs, and live Vercel + Render + Neon deployments are implemented. Several advanced modules from [BRIEF.md](BRIEF.md) remain **Partial** or **Not Implemented** (see the [15-Assessment Status Table](#10-honest-assessment-status-table-all-15-areas)).

### Live Deployment URLs
| Service | Host | Live URL | Health / Docs |
| --- | --- | --- | --- |
| **Frontend Web App** | Vercel (free tier) | https://worksphere-azure.vercel.app | — |
| **Express Core API** | Render (free tier) | https://worksphere-api-onzb.onrender.com | [Health](https://worksphere-api-onzb.onrender.com/health) · [Swagger UI](https://worksphere-api-onzb.onrender.com/api/v1/docs/) |
| **FastAPI Analytics** | Render (free tier) | https://worksphere-analytics-efun.onrender.com | [Health](https://worksphere-analytics-efun.onrender.com/health) (`{"status":"ok","service":"worksphere-analytics"}`) · [Docs](https://worksphere-analytics-efun.onrender.com/docs) |

*(Note: Express API proxies `GET /api/v1/organizations/:orgId/analytics/summary` to FastAPI using server-side `ANALYTICS_SERVICE_URL` and `X-Service-Key` when configured.)*

---

## 1. Project Overview & Implemented Features

WorkSphere isolates multiple organizations (tenants) inside a shared PostgreSQL database so each company sees only its own members, projects, tasks, activity logs, and notifications.

### Implemented Core Capabilities
* **Authentication & Session Security (`apps/api`):** Sign up, login, `crypto.scrypt` password hashing (`timingSafeEqual`), short-lived JWT access tokens (`900s`), SHA-256 hashed refresh-token rotation with family revocation on token reuse, DB-backed logout revocation, and in-memory fixed-window rate limiting (`429 RATE_LIMITED`) on `/register`, `/login` (keyed by `ip + lowercased email`), and `/refresh`.
* **Multi-Tenant Isolation & RBAC (`apps/api`):**
  * **Platform Administrator (`platform_admin`):** Separate system-level role on `users.platform_role` (`GET /api/v1/platform/organizations`, `PATCH /api/v1/platform/organizations/:orgId/status`). Cannot access organization-scoped data without an explicit membership row.
  * **Organization Roles (`memberships.role`):** `owner`, `project_manager`, `member`, and strictly read-only `auditor`, all resolved server-side from PostgreSQL.
* **Projects, Tasks & Optimistic Concurrency (`apps/api`):** Versioned REST APIs (`/api/v1/organizations/:orgId/...`) with pagination/filtering, Zod validation, transactional `activity_logs`, safe member removal (atomically unassigns same-tenant tasks and increments task versions inside the deletion transaction, enforcing `400 LAST_OWNER_REQUIRED`), task `dueDate` support, and `tasks.version` optimistic locking returning **HTTP `409 VERSION_CONFLICT`**.
* **Idempotent Notification Jobs (`apps/api`):** PostgreSQL-backed `notification_jobs` queue using unique `idempotency_key`, `FOR UPDATE SKIP LOCKED` claiming, configurable stale `'processing'` job reclaim on worker restart (`DEFAULT_STALE_PROCESSING_SECONDS = 300`), bounded `max_attempts` retries, and `ON CONFLICT (idempotency_key) DO NOTHING` delivery into `notifications`.
* **Next.js App Router Frontend (`apps/web`):** Responsive Tailwind SaaS shell with persistent desktop sidebar + mobile drawer, role-specific menus and dashboards (`platform_admin`, `owner`, `project_manager`, `member`, `auditor`), inline SVG charts, live organization Analytics page (`/analytics`), owner member role/removal controls, task due dates (`UTC 23:59:59`), `409 VERSION_CONFLICT` recovery + **Reload Latest Task**, pagination (`limit + 1`), and single-flight `401` token refresh.
* **Python FastAPI Analytics & Streaming Export Package (`services/analytics`) & Express Integration:** Standalone service deployed live on Render with `/health`, fail-closed `/ready` + `hmac.compare_digest` `X-Service-Key` verification, Pydantic validation, single-pass streaming aggregation (`StreamingSummaryAccumulator`), streaming CSV/NDJSON task-export processing & validation (`export_processor.py` with `O(1)` memory), and endpoints `/api/v1/analytics/summary`, `/api/v1/analytics/export.csv`, and `/api/v1/analytics/process-export`. Express exposes `GET /api/v1/organizations/:orgId/analytics/summary` (`requireAuth` + `requireOrgMember`), loads up to 10,000 tenant tasks from PostgreSQL (`422` if exceeded rather than truncating), forwards to FastAPI with `X-Service-Key` + configurable timeout, validates upstream responses, and enriches assignee names/emails for the `/analytics` UI.
* **Docs, Seed & CI:** OpenAPI 3.0.3 JSON + Swagger UI (`/api/v1/openapi.json`, `/api/v1/docs/`), [Postman collection](docs/postman_collection.json), idempotent [seed.mjs](apps/api/scripts/seed.mjs), [assessment notes](docs/assessments/), [GitHub Actions CI](.github/workflows/ci.yml), and [Render blueprint](render.yaml).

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
│   │   ├── scripts/                   # migrate.mjs (migrations & table check), seed.mjs (idempotent demo seed)
│   │   ├── src/                       # config, db, docs, middleware (incl. rateLimit.ts), routes, controllers, services, repositories, validation
│   │   └── tests/                     # 7 Vitest + Supertest integration test suites (36 tests)
│   └── web/                           # Next.js 15 App Router frontend
│       ├── e2e/worksphere.spec.ts     # Playwright browser E2E test
│       ├── src/                       # app pages (incl. /analytics), components (AppShell, AnalyticsView, DashboardVisuals, PaginationControls), lib, types
│       └── tests/                     # Vitest unit/component tests (14 tests across frontend & analytics)
├── docs/
│   ├── assessments/                   # 15 short per-assessment verification notes (01-15)
│   └── postman_collection.json        # Postman v2.1 collection
├── services/analytics/                # Reusable Python export-processing package, FastAPI analytics service, samples, pytest & benchmark
├── .env.example                       # Root backend environment template
└── render.yaml                        # Free-tier Render deployment blueprint (API + Analytics live on Render)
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
    Api -->|"POST /api/v1/analytics/summary (X-Service-Key)"| Analytics["FastAPI Analytics (services/analytics :8000)"]
```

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
* `ANALYTICS_SERVICE_URL` — Base URL of FastAPI analytics service (e.g. `http://localhost:8000` or `https://worksphere-analytics-efun.onrender.com`)
* `ANALYTICS_SERVICE_KEY` — Shared server-to-server service key sent by Express in `X-Service-Key` (never use a placeholder or expose to clients)
* `ANALYTICS_SERVICE_TIMEOUT_MS` — Upstream HTTP timeout in milliseconds (`500`–`60000`, default `10000`)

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
Demo accounts are **created by running `npm --prefix apps/api run db:seed` against the deployer's target database** (never assume a fresh or live database is pre-seeded).

The idempotent [seed.mjs](apps/api/scripts/seed.mjs) script refuses to run when `NODE_ENV=production` and requires `SEED_DEMO_PASSWORD` (>= 12 characters) in `.env` or your environment — no default password exists in code or docs. Running it seeds **Acme Demo Workspace** (`slug: acme-demo`), 3 sample projects, 5 sample tasks, sample activity/notifications, and these 5 accounts (password = value of `SEED_DEMO_PASSWORD` set by the deployer):

| Email | Role | Organization | Notes |
| --- | --- | --- | --- |
| `admin@worksphere.demo` | `platform_admin` | None | Platform-level role, intentionally no org membership |
| `owner@worksphere.demo` | `owner` | `acme-demo` | Full workspace & member controls |
| `pm@worksphere.demo` | `project_manager` | `acme-demo` | Delivery, project & task management |
| `member@worksphere.demo` | `member` | `acme-demo` | Assigned tasks & workspace updates |
| `auditor@worksphere.demo` | `auditor` | `acme-demo` | Strictly read-only audit access |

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

### Verified Test Coverage
* **Express API (`npm --prefix apps/api test`):** **7 files, 36 / 36 tests passed** against Neon PostgreSQL (`typecheck` & `tsc` passed; external FastAPI calls mocked in `tests/analytics.test.ts`; `NODE_ENV=test` uses a high default rate-limit ceiling while dedicated `429` tests use custom tiny limits):
  * `tests/health.test.ts` (`3/3`): `/health`, `/ready` (Neon), `/api/v1/openapi.json` & `/api/v1/docs/`
  * `tests/auth.test.ts` (`7/7`): registration, duplicate email `409`, Zod `400`, login failures `401`, refresh-token rotation + family reuse revocation, logout + `/me`, and `429 RATE_LIMITED` on `/login` (`ip + lowercased email`), `/register`, `/refresh`
  * `tests/tenant.test.ts` (`4/4`): unauthenticated `401`, cross-tenant isolation `403`/`404`, `owner`/`project_manager`/`member`/read-only `auditor` permissions, `platform_admin` separation + org suspension
  * `tests/projectsTasks.test.ts` (`4/4`): role permissions, cross-tenant project/task/assignee blocking, concurrent/stale `409 VERSION_CONFLICT`, and transactional task unassignment on member removal
  * `tests/comments.test.ts` (`5/5`): task comments author edit/delete, non-author `403`, auditor read-only `403`, cross-tenant `403`/`404`, member removal history preservation
  * `tests/notifications.test.ts` (`3/3`): `idempotency_key` deduplication, failed-attempt retry → single notification, `max_attempts` stop, and stale `'processing'` job reclaim after worker interruption
  * `tests/analytics.test.ts` (`10/10`): authenticated analytics request, `401` unauthenticated, `403` cross-tenant/non-member, `X-Service-Key` forwarding + secret non-leakage + member workload enrichment, `0`-task organizations, `504` timeout, `503` unavailable, `503` unconfigured/placeholder config, `502` upstream HTTP error, `502` invalid/mismatched upstream response, and `422` refusal to truncate `> 10,000` tasks
* **Next.js Frontend (`apps/web`):**
  * `npm --prefix apps/web test`: **2 files, 14 / 14 tests passed** (`tests/frontend.test.ts` `9/9` + `tests/analytics.test.ts` `5/5` covering `AnalyticsView` data/unassigned rendering, loading skeleton, zero-task empty state, `role="alert"` error banner, and retry state recovery with mocked `fetch`)
  * `npm --prefix apps/web run build`: **Passed** (`11/11` static routes including `/analytics`; `tsc --noEmit` passed)
  * `npm --prefix apps/web run e2e`: Previously verified `1 / 1` Playwright test passed (`worksphere.spec.ts`); Playwright E2E was not re-run during the `feat/analytics-express-integration` pass.
* **FastAPI Analytics & Python Processing (`services/analytics`):**
  * `pytest`: **13 / 13 tests passed** (`7` in `tests/test_analytics.py` + `6` in `tests/test_export_processor.py` covering valid CSV/NDJSON parity, empty inputs, malformed CSV/NDJSON rejection, missing required CSV columns, `20,000`-row `tracemalloc` bounded memory `< 10 MiB`, and chunked `/api/v1/analytics/process-export` streaming)
  * `benchmark.py`: Streamed **25,000** generator tasks in **346.43 ms** (`14.93 KiB` peak traced memory), **50,000** CSV rows (`4.80 MiB`) -> CSV/NDJSON/JSON reports in **5235.29 ms** (`716.81 KiB` peak), and **50,000** NDJSON rows (`9.65 MiB`) in **5064.54 ms** (`568.61 KiB` peak) (sample files in [samples/](services/analytics/samples/), [sample_input.json](services/analytics/sample_input.json), [sample_output.json](services/analytics/sample_output.json))

### Organization Analytics Endpoint (`GET /api/v1/organizations/:orgId/analytics/summary`)
* **Authentication & Authorization:** Requires `Authorization: Bearer <accessToken>`. Express enforces organization membership via `requireOrgMember` (PostgreSQL `memberships`), loads up to `10,000` organization tasks, sends them server-to-server to FastAPI `POST /api/v1/analytics/summary` with `X-Service-Key`, validates the upstream JSON and `organizationId` with Zod, and enriches `workloadByAssignee` with member names/emails while keeping `"unassigned"` distinct.
* **Example `200` Response:**
```json
{
  "summary": {
    "organizationId": "550e8400-e29b-41d4-a716-446655440000",
    "organizationName": "Acme Corp",
    "totalTasks": 8,
    "completedTasks": 3,
    "byStatus": { "todo": 2, "in_progress": 2, "in_review": 1, "done": 3 },
    "byPriority": { "low": 1, "medium": 3, "high": 2, "urgent": 2 },
    "overdueCount": 2,
    "completionRate": 37.5,
    "avgCycleTimeHours": null,
    "healthStatus": "at_risk",
    "workloadByAssignee": [
      {
        "assignee": "11111111-1111-1111-1111-111111111111",
        "assigneeName": "Alex Rivera",
        "assigneeEmail": "alex@acme.test",
        "total": 5,
        "open": 3,
        "done": 2,
        "overdue": 1
      },
      {
        "assignee": "unassigned",
        "assigneeName": null,
        "assigneeEmail": null,
        "total": 3,
        "open": 2,
        "done": 1,
        "overdue": 1
      }
    ]
  }
}
```

---

## 9. API Documentation & Postman Collection

* **Express OpenAPI / Swagger:**
  * Local JSON / UI: `http://localhost:4000/api/v1/openapi.json` · `http://localhost:4000/api/v1/docs/`
  * Live Render JSON / UI: `https://worksphere-api-onzb.onrender.com/api/v1/openapi.json` · `https://worksphere-api-onzb.onrender.com/api/v1/docs/`
* **FastAPI OpenAPI / Swagger:**
  * Local: `http://localhost:8000/openapi.json` · `http://localhost:8000/docs`
  * Live Render: `https://worksphere-analytics-efun.onrender.com/openapi.json` · `https://worksphere-analytics-efun.onrender.com/docs`
* **Postman Collection:** Import [docs/postman_collection.json](docs/postman_collection.json) (covers Health/Docs, Auth with `429` notes, Organizations & Members incl. role update & removal, Projects, Tasks incl. `dueDate`, Notifications, Platform Admin, and FastAPI Analytics; `analyticsServiceKey` defaults to `""` so no secret is embedded).

---

## 10. Honest Assessment Status Table (All 15 Areas)

No assessment is labeled **Complete** unless it satisfies all requirements in [BRIEF.md](BRIEF.md). Detailed per-assessment evidence notes live in [docs/assessments/](docs/assessments/).

| # | Assessment Area | Status | What Is Implemented vs. Missing | Details |
| --- | --- | --- | --- | --- |
| **01** | Frontend architecture | **Partial** | Role-specific SaaS sidebar shell & dashboards, inline SVG charts, owner member controls, task `dueDate`, `409` recovery, pagination (`limit + 1`). *Missing:* subtasks/comments/attachments/workflow-rules UI and React Testing Library component tests. | [01](docs/assessments/01-frontend-architecture.md) |
| **02** | Express core API | **Partial** | Versioned layered API for auth (rate-limited), orgs, memberships, projects, tasks (`dueDate`), notifications, activity logs, and platform admin. *Missing:* email invitations, teams, milestones, subtasks, comments, attachments. | [02](docs/assessments/02-express-core-api.md) |
| **03** | PostgreSQL model | **Partial** | Normalized tables, FKs, composite tenant FKs, unique constraints, indexes, transactional migrations (`001`–`003`), idempotent `seed.mjs`. *Missing:* `comments` & `attachments` tables. | [03](docs/assessments/03-postgresql-model.md) |
| **04** | Auth | **Partial** | `scrypt` hashing, short-lived access JWT, refresh-token rotation + reuse detection, DB logout revocation, RBAC, tenant isolation, and in-memory auth rate limiting (`429`). *Missing:* distributed Redis rate limit store & per-IP total login cap. | [04](docs/assessments/04-auth.md) |
| **05** | Python processing | **Complete** | Reusable FastAPI-independent streaming CSV/NDJSON export package (`export_processor.py`, `processor.py`), strict row validation (`rejectedRows`), documented overdue/productivity metrics, streaming CSV/NDJSON/JSON reports, `samples/`, `13/13` `pytest` (`6` export tests), and `50k`-row `tracemalloc` benchmark (`~569–717 KiB` peak). *(Note: uses NDJSON rather than top-level `[...]` JSON arrays for O(1) memory; operates on task exports rather than `activity_logs` or direct Neon queries.)* | [05](docs/assessments/05-python-processing.md) |
| **06** | FastAPI analytics | **Partial** | Express endpoint (`GET /api/v1/organizations/:orgId/analytics/summary`), Next.js `/analytics` dashboard, and FastAPI service deployed on Render (`worksphere-analytics-efun.onrender.com`) with `/health`, fail-closed `/ready`, `X-Service-Key`, Zod/Pydantic validation, and tests (`10` API + `5` Web + `7` Python). *Missing:* CSV export UI proxy, `completed_at` cycle-time tracking, and `>10k` task batching. | [06](docs/assessments/06-fastapi-analytics.md) |
| **07** | Real-time & queues | **Partial** | DB-backed `notification_jobs` queue with `idempotency_key`, `FOR UPDATE SKIP LOCKED`, stale `'processing'` job reclaim on restart, bounded retries, and `notifications`. *Missing:* Redis, BullMQ, WebSockets live updates, dead-letter recovery UI. | [07](docs/assessments/07-realtime-and-queues.md) |
| **08** | Integrations | **Not Implemented** | External email, S3/R2 object storage, calendar sync, webhook signature verification, and sandbox payments are not implemented. | [08](docs/assessments/08-integrations.md) |
| **09** | Docker | **Not Implemented** | Intentionally skipped per [PLAN.md](PLAN.md) in favor of Neon + Render/Vercel + direct local Node/Python runs (see justification below). | [09](docs/assessments/09-docker.md) |
| **10** | Git collaboration | **Partial** | Clean incremental daily commits on `main` plus merged feature-branch PRs `#1`–`#4`. *Missing:* `CODEOWNERS`, branch protection enforcement, and multi-reviewer approvals in solo development. | [10](docs/assessments/10-git-collaboration.md) |
| **11** | CI/CD | **Partial** | [ci.yml](.github/workflows/ci.yml) runs `api` (against a separate PostgreSQL 16 test service, `postgres:16-alpine`, while the configured Neon database is PostgreSQL 18.7), `web`, and `analytics` checks; **WorkSphere CI #4** (`ab5156c`) verified green. *Missing:* CI verification for PR #2–#4, Playwright in CI, security scans, Docker builds, staging/prod deploy & rollback. | [11](docs/assessments/11-ci-cd.md) |
| **12** | Testing | **Partial** | 21 API/DB tests, 9 frontend unit tests (mocked `fetch`), 1 Playwright E2E, 7 Python tests. *Missing:* React component tests, browser `409` E2E test, coverage reports, failure-drill tests. | [12](docs/assessments/12-testing.md) |
| **13** | API docs | **Partial** | Express OpenAPI/Swagger, FastAPI OpenAPI, Postman collection (including all 7 secondary operations, `429`, and `dueDate`). *Missing:* webhook docs and live Postman/Newman run report. | [13](docs/assessments/13-api-docs.md) |
| **14** | Deployment | **Partial** | Web live on Vercel (`worksphere-azure.vercel.app`), Express API (`worksphere-api-onzb.onrender.com`) & FastAPI Analytics (`worksphere-analytics-efun.onrender.com`) live on Render + Neon PostgreSQL (`neondb`). *Missing:* Express-to-Analytics wiring, custom domain, backup/restore drill, monitoring dashboards. | [14](docs/assessments/14-deployment.md) |
| **15** | Incident response | **Not Implemented** | Formal failure-injection drills (DB latency, Redis outage, email failure) and RCA reports are not implemented. | [15](docs/assessments/15-incident-response.md) |

---

## 11. Deployment Architecture & Neon / Render / Vercel Choices

### Free-Tier Architecture (Live)
* **Database:** **Neon** free PostgreSQL `18.7` (`neondb`, migrations `001`–`003` applied; run `npm --prefix apps/api run db:seed` against your target DB to populate demo accounts).
* **Express Core API:** Deployed on **Render** (`plan: free`) at `https://worksphere-api-onzb.onrender.com` (`/health`, `/api/v1/docs/`).
* **FastAPI Analytics deployed on Render:** `https://worksphere-analytics-efun.onrender.com` serves `/health`, `/ready`, `/api/v1/analytics/summary`, and `/api/v1/analytics/export.csv` ([render.yaml](render.yaml)), wired to Express via `ANALYTICS_SERVICE_URL` and `ANALYTICS_SERVICE_KEY`.
* **Frontend Web App:** Deployed on **Vercel** (`apps/web`, free tier) at `https://worksphere-azure.vercel.app` with `NEXT_PUBLIC_API_BASE_URL` pointing to `https://worksphere-api-onzb.onrender.com` (and the Vercel domain configured in `CORS_ORIGIN`).

### Justification for Managed Free Tools Instead of Docker / Cloud VM (`BRIEF.md` §13)
Per [PLAN.md](PLAN.md), this build uses free managed services (**Neon**, **Render**, **Vercel**) instead of local Docker containers and a paid cloud VM because of the strict **7-day timeline** and **\$0 budget** constraint, prioritizing core multi-tenant data isolation, transactional integrity, optimistic concurrency, idempotent job retries, and automated testing first.

---

## 12. Known Limitations, Incomplete Features & Not Verified Yet
* **Render/Vercel free-tier cold starts:** Render free web services sleep after ~15 minutes of inactivity, causing **30–50s cold-start latency** on the first wake request.
* **In-memory auth rate limiter:** [rateLimit.ts](apps/api/src/middleware/rateLimit.ts) stores counters in process memory (resets on restart and is **per API instance**, not shared via Redis). In addition, `/login` is keyed by `ip + lowercased email`, so there is **no separate per-IP total login cap** across many different email addresses.
* **Task due dates stored as UTC end-of-day:** Selecting a calendar date (`YYYY-MM-DD`) in [tasks/page.tsx](apps/web/src/app/tasks/page.tsx) converts it via [validation.ts](apps/web/src/lib/validation.ts) to UTC `23:59:59.000Z` to satisfy the API's ISO-datetime-with-offset rule; there is no time-of-day or timezone picker.
* **Analytics integration constraints:** `GET /api/v1/organizations/:orgId/analytics/summary` enforces FastAPI's 10,000-task limit by returning `422 ANALYTICS_TASK_LIMIT_EXCEEDED` instead of silently truncating; `avgCycleTimeHours` stays `null` because `tasks` does not store `completed_at`; Render free-tier analytics cold starts (30–50s) exceed the default `10000` ms `ANALYTICS_SERVICE_TIMEOUT_MS` unless raised (up to `60000` ms) or kept warm; FastAPI's `/api/v1/analytics/export.csv` is not yet proxied via Express.
* **Demo seeding is manual:** Demo users exist only in databases where the deployer has run `npm --prefix apps/api run db:seed` (the live database is not assumed pre-seeded).
* **Not verified yet:**
  * GitHub Actions CI run status for **PR #2** (`6212446`), **PR #3** (`2e43e9c`), and **PR #4** (`37e7f43`) has not yet been confirmed from the GitHub Actions tab (only **WorkSphere CI #4** on `ab5156c` was verified).
  * Local `uvicorn` daemon startup (`services/analytics`) and Postman collection interactive runner execution were not run as live interactive sessions (OpenAPI/Postman changes are verified via API build, API tests, and `JSON.parse`).
* **Frontend & E2E notes:** Auth tokens are stored in `sessionStorage` (clears on tab close, not `HttpOnly` cookies); `worksphere.spec.ts` leaves synthetic `e2e.*` test rows in Neon and covers registration, org/project/task creation, and cross-tenant `403`, while `409` banner recovery, member controls, and `platform_admin` UI rely on API integration tests and mocked frontend unit tests.
* **Deferred `BRIEF.md` scope:** Items marked **Partial** or **Not Implemented** above — external integrations (email/storage/calendar/payments), Docker/Compose, Redis/BullMQ/WebSockets, teams/milestones/subtasks/comments/attachments/invitations, Playwright in CI, and incident-response drills.
