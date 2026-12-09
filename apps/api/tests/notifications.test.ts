import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";
import {
  claimDueNotificationJobs,
  enqueueNotificationJob,
} from "../src/repositories/notification.repository.js";
import { processPendingNotificationJobs } from "../src/services/notificationWorker.service.js";

const app = createApp();
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

function tag(): string {
  return crypto.randomUUID().slice(0, 8);
}

async function registerUser(label: string) {
  const res = await request(app).post("/api/v1/auth/register").send({
    email: `vitest.${label}.${tag()}@example.test`,
    fullName: `User ${label}`,
    password: "StrongPassword123!",
  });
  expect(res.status).toBe(201);
  createdUserIds.push(res.body.user.id);
  return {
    id: res.body.user.id as string,
    email: res.body.user.email as string,
    accessToken: res.body.accessToken as string,
  };
}

describe("Day 4: Idempotent Notification Jobs & Safe Retries", () => {
  afterAll(async () => {
    try {
      if (createdOrgIds.length > 0) {
        await pool.query("DELETE FROM notifications WHERE organization_id = ANY($1::uuid[])", [
          createdOrgIds,
        ]);
        await pool.query("DELETE FROM notification_jobs WHERE organization_id = ANY($1::uuid[])", [
          createdOrgIds,
        ]);
        await pool.query("DELETE FROM tasks WHERE organization_id = ANY($1::uuid[])", [
          createdOrgIds,
        ]);
        await pool.query("DELETE FROM projects WHERE organization_id = ANY($1::uuid[])", [
          createdOrgIds,
        ]);
        await pool.query("DELETE FROM memberships WHERE organization_id = ANY($1::uuid[])", [
          createdOrgIds,
        ]);
        await pool.query("DELETE FROM organizations WHERE id = ANY($1::uuid[])", [createdOrgIds]);
      }
      if (createdUserIds.length > 0) {
        await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
      }
    } finally {
      await closePool();
    }
  }, 60_000);

  it("enqueues idempotent jobs and prevents duplicate notifications across retries", async () => {
    const [owner, member] = await Promise.all([
      registerUser("notif-owner"),
      registerUser("notif-member"),
    ]);

    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Notif Org", slug: `notif-${tag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    const addMember = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: member.email, role: "member" });
    expect(addMember.status).toBe(201);

    const projRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Notif Project" });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.project.id as string;

    const taskRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({
        projectId,
        title: "Review deployment checklist",
        assignedTo: member.id,
      });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.task.id as string;
    const expectedKey = `task-assigned:${taskId}:v1:${member.id}`;

    // Duplicate enqueue with the exact same idempotency_key must be ignored
    const duplicateEnqueue = await enqueueNotificationJob({
      organizationId: orgId,
      recipientUserId: member.id,
      taskId,
      eventType: "task.assigned",
      idempotencyKey: expectedKey,
      payload: { taskId, taskTitle: "Review deployment checklist", version: 1 },
    });
    expect(duplicateEnqueue.inserted).toBe(false);

    // Attempt #1 fails transiently -> 0 notifications created, job status = failed, attempts = 1
    const firstAttempt = await processPendingNotificationJobs({
      organizationId: orgId,
      retryDelaySeconds: 0,
      deliverFn: async () => {
        throw new Error("Simulated transient delivery error");
      },
    });
    expect(firstAttempt).toEqual({
      claimed: 1,
      completed: 0,
      failed: 1,
      notificationsCreated: 0,
    });

    // Attempt #2 succeeds via API worker endpoint -> exactly 1 notification created
    const secondAttemptRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/notification-jobs/process`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ limit: 10 });
    expect(secondAttemptRes.status).toBe(200);
    expect(secondAttemptRes.body.result).toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
      notificationsCreated: 1,
    });

    // Running worker again claims 0 jobs and creates 0 extra notifications
    const thirdAttemptRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/notification-jobs/process`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ limit: 10 });
    expect(thirdAttemptRes.status).toBe(200);
    expect(thirdAttemptRes.body.result.claimed).toBe(0);

    // Member reads notifications via API -> exactly 1 notification exists
    const listRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/notifications`)
      .set("Authorization", `Bearer ${member.accessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.notifications).toHaveLength(1);
    expect(listRes.body.notifications[0]).toMatchObject({
      organizationId: orgId,
      recipientUserId: member.id,
      taskId,
      idempotencyKey: expectedKey,
    });

    const jobRow = await pool.query<{ status: string; attempts: number }>(
      "SELECT status, attempts FROM notification_jobs WHERE idempotency_key = $1",
      [expectedKey]
    );
    expect(jobRow.rows[0]).toEqual({ status: "completed", attempts: 2 });
  });

  it("stops retrying after max_attempts is reached", async () => {
    const owner = await registerUser("notif-max");
    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Max Attempts Org", slug: `max-${tag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    const key = `manual-test:${orgId}:${tag()}`;
    const enq = await enqueueNotificationJob({
      organizationId: orgId,
      recipientUserId: owner.id,
      taskId: null,
      eventType: "system.alert",
      idempotencyKey: key,
      payload: {},
      maxAttempts: 2,
    });
    expect(enq.inserted).toBe(true);

    // Fail twice (attempts reaches max_attempts = 2)
    await processPendingNotificationJobs({
      organizationId: orgId,
      retryDelaySeconds: 0,
      deliverFn: async () => {
        throw new Error("Failure 1");
      },
    });
    await processPendingNotificationJobs({
      organizationId: orgId,
      retryDelaySeconds: 0,
      deliverFn: async () => {
        throw new Error("Failure 2");
      },
    });

    // Third run must NOT claim exhausted job
    const thirdRun = await processPendingNotificationJobs({
      organizationId: orgId,
      retryDelaySeconds: 0,
    });
    expect(thirdRun.claimed).toBe(0);

    const jobRow = await pool.query<{
      status: string;
      attempts: number;
      last_error: string | null;
    }>(
      "SELECT status, attempts, last_error FROM notification_jobs WHERE idempotency_key = $1",
      [key]
    );
    expect(jobRow.rows[0]).toEqual({
      status: "failed",
      attempts: 2,
      last_error: "Failure 2",
    });
  });

  it("reclaims stale 'processing' jobs on worker restart without creating duplicate notifications", async () => {
    const [owner, member] = await Promise.all([
      registerUser("notif-reclaim-owner"),
      registerUser("notif-reclaim-member"),
    ]);

    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Reclaim Org", slug: `reclaim-${tag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    const addMember = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: member.email, role: "member" });
    expect(addMember.status).toBe(201);

    // 1. Enqueue and claim a job, simulating an unexpected worker crash while in 'processing'
    const crashKey = `crash-recovery:${orgId}:${tag()}`;
    await enqueueNotificationJob({
      organizationId: orgId,
      recipientUserId: member.id,
      taskId: null,
      eventType: "task.assigned",
      idempotencyKey: crashKey,
      payload: { taskTitle: "Recovered task" },
    });

    const claimedBeforeCrash = await claimDueNotificationJobs({
      organizationId: orgId,
      limit: 10,
    });
    expect(claimedBeforeCrash).toHaveLength(1);
    expect(claimedBeforeCrash[0]?.status).toBe("processing");

    // Fresh 'processing' job must NOT be reclaimed before the threshold elapses
    const freshRun = await processPendingNotificationJobs({
      organizationId: orgId,
      staleAfterSeconds: 60,
    });
    expect(freshRun.claimed).toBe(0);

    // Configurable threshold (0s) reclaims the stuck job and delivers exactly 1 notification
    await new Promise((resolve) => setTimeout(resolve, 25));
    const recoveredRun = await processPendingNotificationJobs({
      organizationId: orgId,
      staleAfterSeconds: 0,
    });
    expect(recoveredRun).toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
      notificationsCreated: 1,
    });

    // 2. Simulate a crash AFTER notification insert but BEFORE marking job completed (stale updated_at)
    const duplicateCrashKey = `crash-after-delivery:${orgId}:${tag()}`;
    const staleJobInsert = await pool.query<{ id: string }>(
      `
      INSERT INTO notification_jobs (
        organization_id,
        recipient_user_id,
        task_id,
        event_type,
        idempotency_key,
        payload,
        status,
        attempts,
        max_attempts,
        updated_at
      )
      VALUES (
        $1,
        $2,
        NULL,
        'task.assigned',
        $3,
        '{"taskTitle":"Already notified"}'::jsonb,
        'processing',
        1,
        3,
        NOW() - INTERVAL '10 minutes'
      )
      RETURNING id
      `,
      [orgId, member.id, duplicateCrashKey]
    );
    const staleJobId = staleJobInsert.rows[0]!.id;

    await pool.query(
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
      VALUES ($1, $2, NULL, $3, 'task.assigned', $4, 'You were assigned to "Already notified".')
      `,
      [orgId, member.id, staleJobId, duplicateCrashKey]
    );

    // Default stale threshold (300s) reclaims it, completes the job, and creates 0 duplicate notifications
    const defaultThresholdRun = await processPendingNotificationJobs({
      organizationId: orgId,
    });
    expect(defaultThresholdRun).toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
      notificationsCreated: 0,
    });

    const notifsRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/notifications`)
      .set("Authorization", `Bearer ${member.accessToken}`);
    expect(notifsRes.status).toBe(200);
    expect(notifsRes.body.notifications).toHaveLength(2);
  });
});
