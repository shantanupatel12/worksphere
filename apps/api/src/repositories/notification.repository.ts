import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";

export type NotificationJobStatus = "pending" | "processing" | "completed" | "failed";

export interface NotificationJobRecord {
  id: string;
  organizationId: string;
  recipientUserId: string;
  taskId: string | null;
  eventType: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: NotificationJobStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextRunAt: Date;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationRecord {
  id: string;
  organizationId: string;
  recipientUserId: string;
  taskId: string | null;
  notificationJobId: string;
  eventType: string;
  idempotencyKey: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}

interface NotificationJobRow {
  id: string;
  organization_id: string;
  recipient_user_id: string;
  task_id: string | null;
  event_type: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  status: NotificationJobStatus;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  next_run_at: Date;
  processed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface NotificationRow {
  id: string;
  organization_id: string;
  recipient_user_id: string;
  task_id: string | null;
  notification_job_id: string;
  event_type: string;
  idempotency_key: string;
  message: string;
  read_at: Date | null;
  created_at: Date;
}

function mapJobRow(row: NotificationJobRow): NotificationJobRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    recipientUserId: row.recipient_user_id,
    taskId: row.task_id,
    eventType: row.event_type,
    idempotencyKey: row.idempotency_key,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lastError: row.last_error,
    nextRunAt: row.next_run_at,
    processedAt: row.processed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNotificationRow(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    recipientUserId: row.recipient_user_id,
    taskId: row.task_id,
    notificationJobId: row.notification_job_id,
    eventType: row.event_type,
    idempotencyKey: row.idempotency_key,
    message: row.message,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function enqueueNotificationJob(
  input: {
    organizationId: string;
    recipientUserId: string;
    taskId: string | null;
    eventType: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    maxAttempts?: number;
  },
  client?: PoolClient
): Promise<{ job: NotificationJobRecord; inserted: boolean }> {
  const executor = client ?? pool;

  const insertRes = await executor.query<NotificationJobRow>(
    `
    INSERT INTO notification_jobs (
      organization_id,
      recipient_user_id,
      task_id,
      event_type,
      idempotency_key,
      payload,
      max_attempts
    )
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING *
    `,
    [
      input.organizationId,
      input.recipientUserId,
      input.taskId,
      input.eventType,
      input.idempotencyKey,
      JSON.stringify(input.payload),
      input.maxAttempts ?? 3,
    ]
  );

  if (insertRes.rows[0]) {
    return { job: mapJobRow(insertRes.rows[0]), inserted: true };
  }

  const existingRes = await executor.query<NotificationJobRow>(
    "SELECT * FROM notification_jobs WHERE idempotency_key = $1 LIMIT 1",
    [input.idempotencyKey]
  );

  return { job: mapJobRow(existingRes.rows[0]!), inserted: false };
}

export async function reclaimStaleProcessingJobs(input: {
  staleAfterSeconds: number;
  organizationId?: string;
}): Promise<number> {
  const safeThresholdSeconds = Math.max(0, Math.floor(input.staleAfterSeconds));

  const res = await pool.query<{ id: string }>(
    `
    UPDATE notification_jobs
    SET
      status = 'failed',
      last_error = COALESCE(last_error, 'Reclaimed stale processing job after worker interruption'),
      next_run_at = NOW()
    WHERE status = 'processing'
      AND updated_at <= NOW() - ($1 * INTERVAL '1 second')
      AND ($2::uuid IS NULL OR organization_id = $2)
    RETURNING id
    `,
    [safeThresholdSeconds, input.organizationId ?? null]
  );

  return res.rowCount ?? 0;
}

export async function claimDueNotificationJobs(input: {
  limit: number;
  organizationId?: string;
}): Promise<NotificationJobRecord[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const selectRes = await client.query<{ id: string }>(
      `
      SELECT id
      FROM notification_jobs
      WHERE status IN ('pending', 'failed')
        AND attempts < max_attempts
        AND next_run_at <= NOW()
        AND ($1::uuid IS NULL OR organization_id = $1)
      ORDER BY next_run_at ASC, created_at ASC
      LIMIT $2
      FOR UPDATE SKIP LOCKED
      `,
      [input.organizationId ?? null, input.limit]
    );

    const ids = selectRes.rows.map((r) => r.id);
    if (ids.length === 0) {
      await client.query("COMMIT");
      return [];
    }

    const updateRes = await client.query<NotificationJobRow>(
      `
      UPDATE notification_jobs
      SET status = 'processing', attempts = attempts + 1
      WHERE id = ANY($1::uuid[])
      RETURNING *
      `,
      [ids]
    );

    await client.query("COMMIT");
    return updateRes.rows.map(mapJobRow);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function completeNotificationJobWithDelivery(input: {
  job: NotificationJobRecord;
  message: string;
}): Promise<{ notificationCreated: boolean }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query<{ id: string }>(
      `
      INSERT INTO notifications (
        organization_id,
        recipient_user_id,
        task_id,
        notification_job_id,
        event_type,
        idempotency_key,
        message
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING id
      `,
      [
        input.job.organizationId,
        input.job.recipientUserId,
        input.job.taskId,
        input.job.id,
        input.job.eventType,
        input.job.idempotencyKey,
        input.message,
      ]
    );

    await client.query(
      `
      UPDATE notification_jobs
      SET status = 'completed', last_error = NULL, processed_at = NOW()
      WHERE id = $1
      `,
      [input.job.id]
    );

    await client.query("COMMIT");
    return { notificationCreated: (inserted.rowCount ?? 0) > 0 };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function markNotificationJobFailed(input: {
  jobId: string;
  errorMessage: string;
  retryDelaySeconds: number;
}): Promise<void> {
  await pool.query(
    `
    UPDATE notification_jobs
    SET
      status = 'failed',
      last_error = $2,
      next_run_at = NOW() + ($3 * INTERVAL '1 second')
    WHERE id = $1
    `,
    [input.jobId, input.errorMessage.slice(0, 1000), input.retryDelaySeconds]
  );
}

export async function listNotificationsForUserInOrg(input: {
  organizationId: string;
  recipientUserId: string;
  limit: number;
  offset: number;
}): Promise<NotificationRecord[]> {
  const res = await pool.query<NotificationRow>(
    `
    SELECT id, organization_id, recipient_user_id, task_id, notification_job_id,
           event_type, idempotency_key, message, read_at, created_at
    FROM notifications
    WHERE organization_id = $1 AND recipient_user_id = $2
    ORDER BY created_at DESC
    LIMIT $3 OFFSET $4
    `,
    [input.organizationId, input.recipientUserId, input.limit, input.offset]
  );

  return res.rows.map(mapNotificationRow);
}
