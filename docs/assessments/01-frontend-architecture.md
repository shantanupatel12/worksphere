# Assessment 01: Frontend Architecture

**Status:** Partial

## What Was Asked
Build a responsive Next.js App Router frontend with role-specific layouts (`platform_admin`, `owner`, `project_manager`, `member`, `auditor`), reusable forms, protected routes, loading/empty/error states, and accessibility.

## What I Built
* Shared SaaS sidebar shell & mobile drawer with role-specific menus ([AppShell.tsx](../../apps/web/src/components/AppShell.tsx), [permissions.ts](../../apps/web/src/lib/permissions.ts)).
* Role-differentiated dashboards, KPI cards, inline SVG progress ring & breakdown charts ([dashboard/page.tsx](../../apps/web/src/app/dashboard/page.tsx), [DashboardVisuals.tsx](../../apps/web/src/components/DashboardVisuals.tsx)).
* Protected pages, owner member role/removal controls, task due dates (`UTC 23:59:59.000Z`), `409 VERSION_CONFLICT` recovery + **Reload Latest Task**, and `limit + 1` pagination ([ProtectedRoute.tsx](../../apps/web/src/components/ProtectedRoute.tsx), [PaginationControls.tsx](../../apps/web/src/components/PaginationControls.tsx), [projects/page.tsx](../../apps/web/src/app/projects/page.tsx), [tasks/page.tsx](../../apps/web/src/app/tasks/page.tsx), [platform/page.tsx](../../apps/web/src/app/platform/page.tsx)).
* Responsive auth screens with Zod validation and CSS 3D hero cards ([login/page.tsx](../../apps/web/src/app/login/page.tsx), [register/page.tsx](../../apps/web/src/app/register/page.tsx)).

## How to Verify
* Live app: https://worksphere-azure.vercel.app
* Local checks: `npm --prefix apps/web run typecheck`, `npm --prefix apps/web test`, `npm --prefix apps/web run build`

## Test & CI Evidence
* [frontend.test.ts](../../apps/web/tests/frontend.test.ts): 9 Vitest unit tests (mocked `fetch`) cover RBAC helpers, role sidebar items, metrics, UTC due-date conversion, pagination slicing, single-flight `401` refresh, and `409` extraction.
* [worksphere.spec.ts](../../apps/web/e2e/worksphere.spec.ts): 1 Playwright E2E test verifies registration, org/project/task creation (`v1`), and cross-tenant `403` isolation.

## Honest Status & Known Gaps
* **Partial:** Core role views and workflows work cleanly, but subtasks, comments, attachments, workflow-rule UI, and React Testing Library component tests are not implemented.
* Tokens live in `sessionStorage` rather than `HttpOnly` cookies.
