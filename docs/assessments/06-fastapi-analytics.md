# Assessment 06: FastAPI Analytics

**Status:** Partial

## What Was Asked
Build an independently deployable FastAPI service for project health, workload, cycle time, and delivery analytics with Pydantic validation, service authentication, health/readiness endpoints, and wire it securely to the Express API and Next.js frontend.

## What I Built
* **FastAPI Analytics Service (`services/analytics/app/`):** Exposes `/health`, fail-closed `/ready` (`503` if unconfigured outside local dev), `hmac.compare_digest` `X-Service-Key` verification, `/api/v1/analytics/summary`, and `/api/v1/analytics/export.csv` ([main.py](../../services/analytics/app/main.py), [schemas.py](../../services/analytics/app/schemas.py), [processor.py](../../services/analytics/app/processor.py), [config.py](../../services/analytics/app/config.py)).
* **Express Integration Endpoint (`GET /api/v1/organizations/:orgId/analytics/summary`):**
  * **Route & Controller:** [analytics.routes.ts](../../apps/api/src/routes/analytics.routes.ts), [analytics.controller.ts](../../apps/api/src/controllers/analytics.controller.ts), mounted in [app.ts](../../apps/api/src/app.ts).
  * **Security & Tenant Isolation:** Protected by `requireAuth` and `requireOrgMember(...ALL_ORG_ROLES)` (`owner`, `project_manager`, `member`, `auditor`), using DB-resolved `req.tenant.organizationId`. Server-side `ANALYTICS_SERVICE_KEY` is sent via `X-Service-Key` and never exposed to clients.
  * **Database & Bounds:** Reuses `listTasksByOrg` ([task.repository.ts](../../apps/api/src/repositories/task.repository.ts)) and `listMembersByOrg` ([organization.repository.ts](../../apps/api/src/repositories/organization.repository.ts)) with `limit = 10001` to reject organizations exceeding FastAPI's `10,000`-task input limit (`422 ANALYTICS_TASK_LIMIT_EXCEEDED`) instead of truncating silently.
  * **Resilience & Upstream Validation:** Configured via `ANALYTICS_SERVICE_URL`, `ANALYTICS_SERVICE_KEY`, and `ANALYTICS_SERVICE_TIMEOUT_MS` (default `10000` ms) in [env.ts](../../apps/api/src/config/env.ts). Validates upstream responses with [analytics.validation.ts](../../apps/api/src/validation/analytics.validation.ts) (including `organizationId` match) and maps timeouts (`504`), unavailable/unconfigured service (`503`), and invalid/errored upstream payloads (`502`).
* **Next.js Analytics Dashboard (`/analytics`):**
  * [analytics/page.tsx](../../apps/web/src/app/analytics/page.tsx), [AnalyticsView.tsx](../../apps/web/src/components/AnalyticsView.tsx), [api.ts](../../apps/web/src/lib/api.ts), and [permissions.ts](../../apps/web/src/lib/permissions.ts).
  * Displays total tasks, completed tasks, completion percentage, overdue tasks, project health (`Healthy` / `At Risk` / `Critical`), task status distribution, priority distribution, and team workload by assignee (explicitly labeling `"Unassigned"` tasks), with skeleton loading, empty state, and `role="alert"` error + Retry recovery.
* **Live Deployment:** Deployed on Render at `https://worksphere-analytics-efun.onrender.com` (`/health` returns `{"status":"ok","service":"worksphere-analytics"}`).

## Endpoint & Example Response
* **Endpoint:** `GET /api/v1/organizations/:orgId/analytics/summary`
* **Authentication:** `Authorization: Bearer <accessToken>` (Express resolves org membership from PostgreSQL; Express attaches `X-Service-Key` server-to-server to FastAPI)
* **Environment Variables (Express API server):**
  * `ANALYTICS_SERVICE_URL` — Base URL of FastAPI analytics service (e.g. `http://localhost:8000` or `https://worksphere-analytics-efun.onrender.com`)
  * `ANALYTICS_SERVICE_KEY` — Shared secret sent in `X-Service-Key` header (must not be a placeholder)
  * `ANALYTICS_SERVICE_TIMEOUT_MS` — Request timeout in milliseconds (`500`–`60000`, default `10000`)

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

## Setup & Verification
1. Set `ANALYTICS_SERVICE_URL`, `ANALYTICS_SERVICE_KEY`, and optionally `ANALYTICS_SERVICE_TIMEOUT_MS` in `.env` (and configure the matching `ANALYTICS_SERVICE_KEY` on FastAPI).
2. Start FastAPI (`services/analytics`), Express (`apps/api`), and Next.js (`apps/web`), or open `/analytics` after signing in.
3. Run tests:
   * API tests: `npm --prefix apps/api test`
   * Web tests: `npm --prefix apps/web test`
   * Python tests: `.\services\analytics\.venv\Scripts\python.exe -m pytest -c services\analytics\pyproject.toml services\analytics\tests -v`

## Test Evidence
* **Express API (`tests/analytics.test.ts` — `10/10` passed with mocked FastAPI `fetch` against Neon PostgreSQL):** covers `401` unauthenticated, `403` cross-tenant/non-member, `200` authorized proxy with `X-Service-Key` + secret non-leakage + workload enrichment, `0`-task organizations, `504` timeout, `503` service unavailable, `503` missing/placeholder config, `502` upstream HTTP error, `502` invalid/mismatched upstream response, and `422` refusal to truncate `> 10,000` tasks.
* **Next.js Web (`tests/analytics.test.ts` — `5/5` passed):** covers `AnalyticsView` data rendering (incl. `Unassigned`), loading skeleton, zero-task empty state, `role="alert"` error banner, and retry state recovery over mocked `fetch`.
* **FastAPI Python (`services/analytics/tests/test_analytics.py` — `7/7` passed):** covers `/health`, `/ready`, fail-closed `503`, explicit local dev key fallback, `401` key check, `422` validation, summary metrics, and streaming CSV export.

## Honest Status & Known Gaps
* **Partial:** Express-to-FastAPI integration and the `/analytics` UI are implemented and tested, while the following gaps remain:
  * **Cycle time (`avgCycleTimeHours`):** Remains `null` because the `tasks` PostgreSQL table does not store a `completed_at` timestamp (and Express intentionally never invents cycle time).
  * **10,000-task limit:** Express enforces FastAPI's 10,000-task ceiling cleanly by returning `422 ANALYTICS_TASK_LIMIT_EXCEEDED` instead of silently truncating; async batching/streaming from DB is not yet wired.
  * **Render free-tier cold start vs timeout:** Render free-tier analytics instances can take 30–50s to wake from sleep, exceeding the default `10000` ms `ANALYTICS_SERVICE_TIMEOUT_MS` unless increased (up to `60000` ms) or kept warm.
  * **CSV export proxy:** FastAPI exposes `/api/v1/analytics/export.csv`, which is not yet proxied via Express/UI.
