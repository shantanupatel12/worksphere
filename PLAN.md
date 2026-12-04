# WorkSphere — 7-Day Beginner Plan ($0 / Free Tools Only)

> **Status:** Approved plan (ready for Day 1).  
> **Goal:** Build a working, tested, deployed core of WorkSphere in 7 days for $0 using simple, free tools, without delaying the core features. Commit small working steps to Git every day. Anything that does not fully meet [BRIEF.md](BRIEF.md) will be clearly labeled as **Partial** or **Not Started** in `README.md`.

---

## Free Tools & Hosting Used

| Part | Tool (Free Tier) | Why We Chose It |
| --- | --- | --- |
| **Database** | **Neon** (Free PostgreSQL) | Real cloud PostgreSQL database with no local Docker setup needed right now. |
| **Core Backend API** | **Node.js + Express + TypeScript** | Handles login, company data rules, projects, tasks, and notification jobs. |
| **Frontend (Screens)** | **Next.js (App Router) + Tailwind CSS** | Builds responsive web pages for each user role. |
| **Analytics Service** | **Python 3 + FastAPI** | Small separate service for project/task analytics (added after core works). |
| **Testing** | **Vitest / Jest, Supertest, pytest, Playwright** | Proves login, company separation, duplicate-job protection, and screens work. |
| **CI Automation** | **GitHub Actions** | Automatically runs tests when you push code to GitHub (free for public repos). |
| **Deployment** | **Vercel (Frontend) + Render (APIs) + Neon (DB)** | $0 live hosting with HTTPS URLs. *(Note: Render free services sleep when idle.)* |
| **API Docs** | **OpenAPI/Swagger + Postman Collection** | Interactive docs plus a ready-to-import `postman_collection.json`. |

---

## Core First: 7-Day Schedule

The core (database → login → company separation & roles → projects/tasks + safe notification job → screens → tests) comes first on **Days 1–5**. Extra brief requirements (FastAPI, GitHub Actions, Postman, free deployment) follow on **Day 6**, and **Day 7** is reserved for testing, bug fixes, README, and demo practice. **Every day, commit small working steps to Git.**

### Day 1 — Setup & Database (Neon PostgreSQL)
* **Before coding:** Install Git (your step), verify Node.js + `npm`, and create a free **Neon** PostgreSQL database.
* **Database tables (with migrations & seed script):**
  * `organizations` (companies)
  * `users` (accounts, plus a flag or system role for `platform_admin`)
  * `memberships` (links a user to a company with a role: `owner`, `project_manager`, `member`, `auditor`)
  * `projects` (belongs to an organization)
  * `tasks` (belongs to a project and organization, includes a `version` column to prevent silent overwrites)
  * `activity_logs` (records who changed what)
  * `notification_jobs` (database-backed queue table with a unique `idempotency_key`, status, retry count, and error info)
* **Safe config:** Create `.env.example` with placeholder variable names (never put real passwords in Git).

### Day 2 — Login & Security Basics (Express API)
* Set up a clean Express folder structure (`routes`, `controllers`, `services`, `repositories`, `middleware`, `validation`).
* Add **Sign up**, **Log in**, **Refresh token rotation**, and **Log out (revocation)**.
* Hash passwords safely on the server; never return secrets or raw stack traces in errors.
* **Tests first:** Automated API tests for sign up, valid login, wrong password rejection, token refresh, and logout.

### Day 3 — Company Data Separation & Roles (Including Platform Admin)
* Enforce server-side checks on every protected route:
  * **Platform Administrator (`platform_admin`):** Can view/manage platform-level organization lists and system health, separate from normal company membership.
  * **Company Roles (`owner`, `project_manager`, `member`, `auditor`):** Strictly scoped to their own `organization_id`. Company A can **never** read, create, update, or delete Company B's data.
  * **Permission rules:** For example, `auditor` is read-only; `member` cannot delete projects or change company settings.
* **Tests:** Automated cross-company access tests (try accessing Company B's resources with Company A's token → must fail) and role-permission tests.

### Day 4 — Projects, Tasks, Concurrency & Idempotent Notification Job
* Build versioned REST APIs (`/api/v1/...`) for **Projects** and **Tasks** (create, list with pagination/filtering, update) with server-side input validation.
* **Prevent silent overwrites:** Require the task's `version` when updating; if two people edit at the same time, the second update gets a clean `409 Conflict` error instead of overwriting silently.
* **Database-backed notification job (with idempotency key):**
  * When a task is assigned or updated, insert a job into `notification_jobs` using a unique `idempotency_key` (for example: `task-assigned:<taskId>:<version>`).
  * A small worker runner processes pending jobs, logs/records simulated notifications into a `notifications` table, and retries failed jobs safely.
  * Because `idempotency_key` is unique in PostgreSQL, running or retrying the same job twice **never** creates a duplicate notification.
* **Tests:**
  * Project/task CRUD and invalid-input tests.
  * Concurrent edit test (two simultaneous updates → one succeeds, one gets `409`).
  * Notification job retry + idempotency test (retried job creates **exactly 1** notification, never 2).

### Day 5 — Website Screens (Next.js Frontend)
* Build clean, responsive screens with loading, empty, and error states:
  * **Login / Sign Up** page
  * **Platform Admin view** (basic organizations overview for `platform_admin`)
  * **Company Dashboard** (projects summary + recent notifications/activity)
  * **Projects Page** (create/view projects, role-aware buttons)
  * **Tasks Page** (create/update tasks, show conflict message if two users edit at once)
* Connect all screens to the Express API and protect private pages.

### Day 6 — FastAPI Analytics Service, E2E Tests, Postman, CI & Free Deployment
*(Only started once Days 1–5 core is working)*
* **Small FastAPI Analytics Service (Python 3):**
  * Separate folder/service with `/health`, `/ready`, service-key check, Pydantic input validation, and an analytics endpoint (e.g., project task counts, overdue tasks, workload summary).
  * Automated `pytest` + `HTTPX` tests (valid request, bad input, unauthorized service key).
* **End-to-End (E2E) & Component Tests:**
  * Playwright test covering: *log in → create project → create task → verify another company cannot see it*.
* **API Docs & Postman:**
  * OpenAPI/Swagger docs for Express and FastAPI + export `postman_collection.json`.
* **GitHub Actions CI:**
  * Add `.github/workflows/ci.yml` to run TypeScript/lint checks, Node/API tests, and Python `pytest` automatically on push/PR.
* **Free Deployment:**
  * Confirm **Neon** database migrations & seed work cleanly.
  * Deploy **Express API** and **FastAPI service** to **Render** (free tier).
  * Deploy **Next.js frontend** to **Vercel** (free tier) and verify live HTTPS login + project/task flow.

### Day 7 — Testing, Bug Fixes, README & Demo Practice
* **Full Test & Bug Fix Pass:**
  * Run all tests from scratch (including live deployed checks) and fix any bugs.
* **Documentation & Diagrams:**
  * Create simple architecture & database ER diagrams (Mermaid in `README.md`).
  * Write a clear `README.md` with setup steps, test commands, live URLs, and an **honest status table** labeling every **Partial** or **Incomplete** item.
* **Live Review & Demo Practice:**
  * Practice tracing one user click from browser → Express API → Neon PostgreSQL → notification job → back.

---

## Honest Scope: What Will Likely Be Complete vs. Partial vs. Incomplete

In `README.md`, **no assessment will be claimed as Complete unless it fully meets [BRIEF.md](BRIEF.md)**. Based on a 7-day beginner schedule:

### Likely Complete (if Days 1–7 stay on track)
* **Core Multi-Tenant Data Model (Assessment 03 core):** Normalized PostgreSQL tables, foreign keys, unique constraints, indexes, migrations, and seed script (using Neon).
* **Core Auth & Company Separation (Assessment 04 core):** Login, refresh-token rotation, logout revocation, `platform_admin` + company roles, and server-side tenant checks with tests.

### Likely Partial (Clearly Labeled as `Partial` in README)
* **01. Frontend Architecture:** Working role-aware Next.js screens for core flows, *missing* advanced modules like subtasks, file upload UI, workflow rule builder, and full audit-log viewer.
* **02. Express Core API:** Clean layered API for auth, organizations, projects, tasks, and basic activity/notifications; *missing* full user email invitations, attachments, and workflow automation rules.
* **05 & 06. Python Processing & FastAPI Analytics:** Small FastAPI analytics service with Pydantic validation, `/health`, and `pytest` tests; *missing* large streaming CSV/JSON dataset benchmark and full cycle-time analytics.
* **07. Real-Time & Queues:** Database-backed notification job with `idempotency_key`, retry logic, and duplicate-prevention tests; *missing* Redis, BullMQ, WebSockets live updates, and dead-letter recovery UI.
* **10. Git Collaboration:** Meaningful commits and PR checklist; *missing* real multi-developer reviews if working solo.
* **11. CI/CD:** GitHub Actions running lint + automated tests; *missing* security/dependency scan gates, Docker registry publishing, staging/production approval pipeline, and rollback automation.
* **12. Testing:** Unit, API, tenant-isolation, concurrency, idempotency-retry, FastAPI, and basic Playwright E2E tests; *missing* full coverage of every edge module and failure drill.
* **13. API Docs:** OpenAPI/Swagger + `postman_collection.json`; *missing* webhook docs and rate-limit examples if not implemented.
* **14. Deployment:** Live free HTTPS deployment on Vercel + Render + Neon; *missing* custom domain, dedicated reverse proxy config, automated backup/restore verification drills, and metrics/monitoring dashboards.

### Likely Not Started / Incomplete (Clearly Labeled in README)
* **08. External Integrations:** Real email provider, cloud object storage (S3/R2), calendar sync, webhook signature verification, and sandbox payments.
* **09. Docker & Docker Compose:** Local containers skipped in favor of Neon + direct local Node/Python runs.
* **15. Incident Response Drills:** Formal failure-injection drills (DB latency, Redis outage, email failure) and written root-cause recovery evidence.

> **Important reminder from [BRIEF.md](BRIEF.md):** Switching away from required tools (such as using Neon/Vercel/Render instead of Docker/VM) normally requires **evaluator approval and a written explanation**. Keep a note explaining why you used free cloud tools for this 7-day build.
