# WorkSphere: Project Brief

Multi-Tenant Project Management and Workflow Automation Platform.
Level: Advanced / Very Difficult. All 15 assessments are mandatory.
(Condensed from the Learner Project Scope and Assessment Handbook v1.0, Orion LMS.)

## 1. Overview
A SaaS platform used by multiple organizations to plan projects, assign work, collaborate, automate workflows, track delivery and analyze team performance. Each organization must see only its own users, projects, tasks, files and reports.

## 2. Roles and modules
Roles: platform administrator, organization owner, project manager, team member, auditor.
Modules: organizations and teams, user invitations, projects and milestones, tasks and subtasks, comments and attachments, activity timeline, workflow rules, notifications, analytics, audit logs.

## 3. Learning outcomes
- Turn a business problem into maintainable architecture and verifiable requirements.
- Typed, responsive React/Next.js frontend and secure Node.js/Express REST APIs.
- PostgreSQL schemas, constraints, transactions, indexes, migrations.
- Python/FastAPI for a clearly bounded processing, analytics or integration service.
- Safe external integrations: timeouts, retries, authentication, webhook verification, idempotency.
- Containers, Git/GitHub, automated checks and deployment with GitHub Actions.
- Unit, API, integration, end-to-end, security and failure-path tests.
- Deploy and operate the app, explain trade-offs, respond to incidents.

## 4. Required stack
- Frontend: React, Next.js App Router, TypeScript, Tailwind CSS or Material UI
- State and data: TanStack Query and/or Redux Toolkit; form validation with a schema library
- Core backend: Node.js, Express.js, REST APIs, modular service architecture
- Python service: Python 3, FastAPI, Pydantic, pytest
- Database: PostgreSQL; ORM/query layer chosen and justified by the learner
- Caching and jobs: Redis; BullMQ or suitable Python job mechanism
- Auth: JWT/session, refresh/revocation, RBAC and resource-level authorization
- Testing: Jest or Vitest, React Testing Library, Supertest, pytest, HTTPX, Playwright
- DevOps: Git, GitHub, Docker, Docker Compose, GitHub Actions
- API docs: OpenAPI/Swagger and Postman collection
- Hosting: cloud VM or managed hosting, DNS, HTTPS, reverse proxy, backups, monitoring

## 5. Architecture expectations
- Next.js is the UI, Express the primary business API, FastAPI a separate service. PostgreSQL is the system of record.
- Define service boundaries and which service owns each data entity; do not duplicate authoritative data.
- Validate all untrusted input on the server; never rely on frontend-only checks.
- Use transactions for all-or-nothing operations; document concurrency decisions.
- Consistent response/error formats, pagination, filtering, request IDs, versioning.
- No secrets in source control; commit only a safe .env.example.
- Background jobs retry-safe and idempotent; record failed jobs with a recovery path.
- Health/readiness endpoints, structured logs, metrics, graceful shutdown.
- Document trade-offs. Partial or mocked work must be clearly identified.

## 6. The 15 assessments
01. Frontend architecture: responsive App Router app; role-specific layouts for platform admins, organization owners, project managers, members; deliberate server/client components; reusable forms; accessible navigation; protected pages.
02. Express core API: versioned REST APIs for organizations, invitations, teams, projects, milestones, tasks, comments, activity history. Separate routes, controllers, services, repositories, validation, middleware.
03. PostgreSQL model: normalized tables, foreign keys, unique constraints, indexes, migrations, tenant ownership for organizations, memberships, projects, tasks, comments, attachments, audit events. Explain decisions.
04. Auth: secure login, short-lived access tokens, refresh-token rotation, logout/revocation, role permissions, record-level tenant checks, all enforced on the server.
05. Python processing: reusable package that processes large task-activity exports, productivity metrics, overdue work, CSV/JSON reports, without loading the whole dataset into memory.
06. FastAPI analytics: independently deployable service for project health, workload, cycle time, delivery analytics; payload validation, service authentication, health/readiness.
07. Real-time and queues: real-time task/project updates; jobs for notifications, reminders, analytics; retries, idempotency, dead-letter handling, safe worker restarts.
08. Integrations: email, object storage, calendar or webhook, sandbox payment if plans exist; verify webhook signatures; prevent duplicate event processing.
09. Docker: containerize frontend, Node API, Python service, PostgreSQL, Redis, workers; multi-stage builds, non-root users, health checks, volumes, internal networks, env templates.
10. Git collaboration: feature branches, meaningful commits, pull requests, code owners, branch protection, review checklists, issues, conflict resolution.
11. CI/CD: GitHub Actions for lint, type checks, unit/integration tests, security/dependency scans, Docker builds, registry publishing, staging deploy, approval-gated production release, rollback.
12. Testing: frontend component, Node unit/API, Python, database integration, Playwright E2E; cover tenant isolation, concurrent edits, permissions, job retries, failures.
13. API docs: OpenAPI/Swagger for Node and FastAPI: auth, examples, validation errors, pagination, webhooks, rate limits, versioning.
14. Deployment: domains, HTTPS, reverse proxy, restricted database access, secrets, backups, restore verification, health checks, logs, monitoring.
15. Incident response: architecture and data-flow diagrams; drills for database latency, Redis outage, duplicate jobs, email failure, stale task updates, cross-tenant access; root-cause analysis and recovery evidence.

### For every assessment
- Clear module boundaries and readable naming; validate input; safe errors with no secrets or stack traces.
- Tests for success, invalid input, authorization/boundary and at least one failure path.
- Where relevant, handle concurrency, duplicates, transactions and safe retries (03, 04, 07, 08, 12, 15).
- 05 and 06: include sample input/output and a small benchmark.
- 09, 11, 14: reproducible local, staging and production-like configuration.
- Evidence: source with meaningful commits, README, tests with captured run or CI result, screenshots/recording/logs/live URL.
- Done means: runs from documented setup, rules enforced by backend, tests pass, and the learner can explain, demo and modify it.

## 7. Capstone challenge
Two users update the same task at nearly the same time. Prevent silent overwrites, keep complete activity history, and avoid duplicate notifications when jobs retry. The evaluator may inject a failure: reproduce, inspect logs and data, find root cause, fix, add a regression test, explain prevention.

## 8. Non-functional requirements
- Security: server-side authorization, input validation, protected secrets, HTTPS, least privilege, no sensitive data in logs.
- Reliability: timeouts, retries, duplicate events, restarts, dependency outages; no blind retry of non-idempotent actions.
- Performance: pagination, indexes for measured queries, no N+1, evidence for optimization claims.
- Accessibility: semantic controls, keyboard navigation, visible validation, loading/empty/error states, responsive.
- Maintainability: clear modules, typed contracts, lint/format, migration discipline, documented config.
- Observability: structured logs, request IDs, health checks, error reporting, metrics.
- Data integrity: constraints, transactions, explicit state transitions, audit history, backup/restore validation.

## 9. Submission package
GitHub URL with history; live app and API URLs where required; README (prerequisites, env setup, migrations, seed data, run, test, deploy); architecture, ER and data-flow diagrams; OpenAPI spec and Postman collection; tests and coverage report; Dockerfiles and Compose; GitHub Actions files and run evidence; deployment, HTTPS, backup and restore evidence; demo recording or live demo; known limitations.

## 10. Scoring
Per assessment (100): functional correctness 30, architecture 25, code quality 15, testing and error handling 15, documentation and demo 15. Total 1,500.
Bands: 90-100 Exceptional, 80-89 Strong, 70-79 Competent, 60-69 Needs improvement, below 60 Does not meet.
A high total does not waive a critical security or data-integrity failure.

## 11. Live review
Explain the architecture and trace one user journey from browser to database and back. Possibly change a requirement, add a test, debug a defect or explain a query/API decision. Distinguish completed features from mocks. AI assistants are allowed only if cohort policy permits; the learner is responsible for correctness, security, licensing and explaining everything.

## 12. Completion checklist
All 15 demonstrable; meaningful commits and no secrets; installs from documented steps; tests pass; docs and diagrams match the code; HTTPS and database not public; limitations and mocks documented; ready to explain and modify.

## 13. Responsible use
Educational assessment. Use synthetic data and sandbox services. No real payments, medical, payroll, insurance or identity data. A different technology or host needs evaluator approval and a written explanation.
