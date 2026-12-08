# Assessment 03: PostgreSQL Model

**Status:** Partial

## What Was Asked
Design a normalized PostgreSQL schema with foreign keys, unique constraints, indexes, migrations, tenant ownership guarantees, audit logs, and repeatable setup/seed data.

## What I Built
* Transactional SQL migrations in [apps/api/db/migrations/](../../apps/api/db/migrations/) (`001_initial_schema.sql`, `002_refresh_tokens.sql`, `003_notifications.sql`) creating 9 core tables (`organizations`, `users`, `memberships`, `projects`, `tasks`, `activity_logs`, `notification_jobs`, `refresh_tokens`, `notifications`).
* Composite same-tenant foreign keys (`fk_tasks_project_same_tenant`, `fk_tasks_assignee_same_tenant`, `fk_notification_jobs_recipient_same_tenant`), `tasks.version` optimistic lock column, and unique `idempotency_key` constraints.
* Transactional runner [migrate.mjs](../../apps/api/scripts/migrate.mjs) and idempotent demo seed script [seed.mjs](../../apps/api/scripts/seed.mjs).

## How to Verify
* Run `npm --prefix apps/api run db:migrate`, `npm --prefix apps/api run db:verify`, and `npm --prefix apps/api run db:seed` (requires `SEED_DEMO_PASSWORD` >= 12 chars in `.env` and blocks `NODE_ENV=production`).

## Test & CI Evidence
* Neon PostgreSQL 18.7 (`neondb`) passes `db:verify` (9 expected tables) and all 21 backend integration tests. Note: the seed script creates demo data against whichever database the deployer runs it on; the live database is not assumed pre-seeded.

## Honest Status & Known Gaps
* **Partial:** Core multi-tenant tables, composite FKs, indexes, migrations, and seed script are complete; `comments` and `attachments` tables are not implemented.
