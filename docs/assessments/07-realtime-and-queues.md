# Assessment 07: Real-Time & Queues

**Status:** Partial

## What Was Asked
Implement real-time updates and background job queues for notifications and reminders with retries, idempotency, dead-letter handling, and safe worker restarts.

## What I Built
* PostgreSQL-backed `notification_jobs` queue + `notifications` delivery table with unique `idempotency_key` (`ON CONFLICT DO NOTHING`) and `FOR UPDATE SKIP LOCKED` job claiming ([notification.repository.ts](../../apps/api/src/repositories/notification.repository.ts)).
* Safe worker restart recovery (`reclaimStaleProcessingJobs` with configurable `DEFAULT_STALE_PROCESSING_SECONDS = 300`), bounded `max_attempts`, and `POST /api/v1/organizations/:orgId/notification-jobs/process` ([notificationWorker.service.ts](../../apps/api/src/services/notificationWorker.service.ts), [notification.routes.ts](../../apps/api/src/routes/notification.routes.ts)).

## How to Verify
* Run `npx --prefix apps/api vitest run tests/notifications.test.ts` (or full `npm --prefix apps/api test`).

## Test & CI Evidence
* 3 tests in [notifications.test.ts](../../apps/api/tests/notifications.test.ts) verify `idempotency_key` deduplication, failed retry creating exactly 1 notification, `max_attempts` stop, and stale `'processing'` job reclaim after worker interruption without duplicate notifications.

## Honest Status & Known Gaps
* **Partial:** Redis, BullMQ, WebSockets live browser updates, and a dead-letter recovery UI are not implemented.
