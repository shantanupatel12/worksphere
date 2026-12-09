import crypto from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";
import * as taskRepo from "../src/repositories/task.repository.js";
import { ANALYTICS_MAX_TASKS, getOrganizationAnalyticsSummary } from "../src/services/analytics.service.js";

const app = createApp();
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

const ORIGINAL_ANALYTICS_URL = process.env.ANALYTICS_SERVICE_URL;
const ORIGINAL_ANALYTICS_KEY = process.env.ANALYTICS_SERVICE_KEY;
const ORIGINAL_ANALYTICS_TIMEOUT = process.env.ANALYTICS_SERVICE_TIMEOUT_MS;

const TEST_ANALYTICS_URL = "https://analytics.internal.test";
const TEST_ANALYTICS_KEY = "super-secret-analytics-key-value";

interface TestUser {
  id: string;
  email: string;
  fullName: string;
  accessToken: string;
}

function tag(): string {
  return crypto.randomUUID().slice(0, 8);
}

async function registerUser(label: string): Promise<TestUser> {
  const res = await request(app).post("/api/v1/auth/register").send({
    email: `vitest.analytics.${label}.${tag()}@example.test`,
    fullName: `Analytics ${label}`,
    password: "StrongPassword123!",
  });
  expect(res.status).toBe(201);
  createdUserIds.push(res.body.user.id);
  return {
    id: res.body.user.id as string,
    email: res.body.user.email as string,
    fullName: res.body.user.fullName as string,
    accessToken: res.body.accessToken as string,
  };
}

describe("FastAPI Analytics Integration (GET /api/v1/organizations/:orgId/analytics/summary)", () => {
  let owner: TestUser;
  let member: TestUser;
  let auditor: TestUser;
  let outsider: TestUser;

  let orgId: string;
  let orgName: string;
  let emptyOrgId: string;
  let otherOrgId: string;
  let projectId: string;
  let otherProjectId: string;
  let assignedTaskId: string;
  let unassignedTaskId: string;

  beforeAll(async () => {
    [owner, member, auditor, outsider] = await Promise.all([
      registerUser("owner"),
      registerUser("member"),
      registerUser("auditor"),
      registerUser("outsider"),
    ]);

    orgName = "Analytics Alpha Corp";
    const [orgRes, emptyOrgRes, otherOrgRes] = await Promise.all([
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ name: orgName, slug: `analytics-alpha-${tag()}` }),
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ name: "Analytics Empty Corp", slug: `analytics-empty-${tag()}` }),
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${outsider.accessToken}`)
        .send({ name: "Analytics Beta Corp", slug: `analytics-beta-${tag()}` }),
    ]);

    expect(orgRes.status).toBe(201);
    expect(emptyOrgRes.status).toBe(201);
    expect(otherOrgRes.status).toBe(201);

    orgId = orgRes.body.organization.id as string;
    emptyOrgId = emptyOrgRes.body.organization.id as string;
    otherOrgId = otherOrgRes.body.organization.id as string;
    createdOrgIds.push(orgId, emptyOrgId, otherOrgId);

    const addMemberRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: member.email, role: "member" });
    expect(addMemberRes.status).toBe(201);

    const addAuditorRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: auditor.email, role: "auditor" });
    expect(addAuditorRes.status).toBe(201);

    const [projRes, otherProjRes] = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgId}/projects`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ name: "Alpha Project" }),
      request(app)
        .post(`/api/v1/organizations/${otherOrgId}/projects`)
        .set("Authorization", `Bearer ${outsider.accessToken}`)
        .send({ name: "Beta Project" }),
    ]);
    expect(projRes.status).toBe(201);
    expect(otherProjRes.status).toBe(201);
    projectId = projRes.body.project.id as string;
    otherProjectId = otherProjRes.body.project.id as string;

    const [t1Res, t2Res, otherTaskRes] = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgId}/tasks`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({
          projectId,
          title: "Completed analytics pipeline",
          status: "done",
          priority: "high",
          assignedTo: member.id,
          dueDate: "2026-12-01T23:59:59.000Z",
        }),
      request(app)
        .post(`/api/v1/organizations/${orgId}/tasks`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({
          projectId,
          title: "Unassigned urgent backlog",
          status: "in_progress",
          priority: "urgent",
          assignedTo: null,
          dueDate: "2025-01-01T23:59:59.000Z",
        }),
      request(app)
        .post(`/api/v1/organizations/${otherOrgId}/tasks`)
        .set("Authorization", `Bearer ${outsider.accessToken}`)
        .send({
          projectId: otherProjectId,
          title: "Outsider secret task",
          status: "todo",
          priority: "low",
        }),
    ]);

    expect(t1Res.status).toBe(201);
    expect(t2Res.status).toBe(201);
    expect(otherTaskRes.status).toBe(201);
    assignedTaskId = t1Res.body.task.id as string;
    unassignedTaskId = t2Res.body.task.id as string;
  }, 60_000);

  beforeEach(() => {
    process.env.ANALYTICS_SERVICE_URL = TEST_ANALYTICS_URL;
    process.env.ANALYTICS_SERVICE_KEY = TEST_ANALYTICS_KEY;
    process.env.ANALYTICS_SERVICE_TIMEOUT_MS = "5000";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    if (ORIGINAL_ANALYTICS_URL === undefined) delete process.env.ANALYTICS_SERVICE_URL;
    else process.env.ANALYTICS_SERVICE_URL = ORIGINAL_ANALYTICS_URL;

    if (ORIGINAL_ANALYTICS_KEY === undefined) delete process.env.ANALYTICS_SERVICE_KEY;
    else process.env.ANALYTICS_SERVICE_KEY = ORIGINAL_ANALYTICS_KEY;

    if (ORIGINAL_ANALYTICS_TIMEOUT === undefined) delete process.env.ANALYTICS_SERVICE_TIMEOUT_MS;
    else process.env.ANALYTICS_SERVICE_TIMEOUT_MS = ORIGINAL_ANALYTICS_TIMEOUT;

    try {
      if (createdOrgIds.length > 0) {
        await pool.query("DELETE FROM task_comments WHERE organization_id = ANY($1::uuid[])", [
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

  it("returns 401 for unauthenticated requests", async () => {
    const res = await request(app).get(`/api/v1/organizations/${orgId}/analytics/summary`);
    expect(res.status).toBe(401);
  });

  it("blocks unauthorized organization access and cross-tenant requests with 403", async () => {
    const crossOrgRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${outsider.accessToken}`);
    expect(crossOrgRes.status).toBe(403);
    expect(crossOrgRes.body.error.code).toBe("ORG_ACCESS_DENIED");
  });

  it("proxies authorized org tasks to FastAPI with X-Service-Key, enriches workload, and hides internal secrets", async () => {
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: {
      organizationId: string;
      tasks: Array<{ id: string; assignedTo: string | null; completedAt: string | null }>;
    } | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body)) as typeof capturedBody;

      return new Response(
        JSON.stringify({
          organizationId: orgId,
          totalTasks: 2,
          byStatus: { todo: 0, in_progress: 1, in_review: 0, done: 1 },
          byPriority: { low: 0, medium: 0, high: 1, urgent: 1 },
          overdueCount: 1,
          completionRate: 50,
          avgCycleTimeHours: null,
          healthStatus: "critical",
          workloadByAssignee: [
            { assignee: member.id, total: 1, open: 0, done: 1, overdue: 0 },
            { assignee: "unassigned", total: 1, open: 1, done: 0, overdue: 1 },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${auditor.accessToken}`);

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe(`${TEST_ANALYTICS_URL}/api/v1/analytics/summary`);
    expect(capturedHeaders["X-Service-Key"]).toBe(TEST_ANALYTICS_KEY);

    // Only authorized Alpha tasks were sent, never Beta tasks
    expect(capturedBody?.organizationId).toBe(orgId);
    const sentIds = (capturedBody?.tasks ?? []).map((t) => t.id).sort();
    expect(sentIds).toEqual([assignedTaskId, unassignedTaskId].sort());
    expect(capturedBody?.tasks.every((t) => t.completedAt === null)).toBe(true);

    // Response enriched with member identity & unassigned preserved cleanly; no service key leaked
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_KEY);
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_URL);
    expect(res.body.summary).toMatchObject({
      organizationId: orgId,
      organizationName: orgName,
      totalTasks: 2,
      completedTasks: 1,
      overdueCount: 1,
      completionRate: 50,
      avgCycleTimeHours: null,
      healthStatus: "critical",
    });
    expect(res.body.summary.workloadByAssignee).toEqual([
      {
        assignee: member.id,
        assigneeName: member.fullName,
        assigneeEmail: member.email,
        total: 1,
        open: 0,
        done: 1,
        overdue: 0,
      },
      {
        assignee: "unassigned",
        assigneeName: null,
        assigneeEmail: null,
        total: 1,
        open: 1,
        done: 0,
        overdue: 1,
      },
    ]);
  });

  it("handles organizations with zero tasks cleanly", async () => {
    let receivedTasksLength = -1;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { tasks: unknown[] };
      receivedTasksLength = payload.tasks.length;
      return new Response(
        JSON.stringify({
          organizationId: emptyOrgId,
          totalTasks: 0,
          byStatus: { todo: 0, in_progress: 0, in_review: 0, done: 0 },
          byPriority: { low: 0, medium: 0, high: 0, urgent: 0 },
          overdueCount: 0,
          completionRate: 0,
          avgCycleTimeHours: null,
          healthStatus: "healthy",
          workloadByAssignee: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await request(app)
      .get(`/api/v1/organizations/${emptyOrgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(200);
    expect(receivedTasksLength).toBe(0);
    expect(res.body.summary).toMatchObject({
      organizationId: emptyOrgId,
      totalTasks: 0,
      completedTasks: 0,
      overdueCount: 0,
      completionRate: 0,
      healthStatus: "healthy",
      workloadByAssignee: [],
    });
  });

  it("maps FastAPI timeout to HTTP 504 without exposing secrets", async () => {
    process.env.ANALYTICS_SERVICE_TIMEOUT_MS = "500";

    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe("ANALYTICS_TIMEOUT");
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_KEY);
  });

  it("maps unavailable FastAPI service to HTTP 503", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:8000");
      })
    );

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("ANALYTICS_UNAVAILABLE");
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_KEY);
  });

  it("maps invalid or mismatched upstream FastAPI response to HTTP 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            organizationId: otherOrgId, // cross-org mismatch rejected
            totalTasks: "not-a-number",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("ANALYTICS_INVALID_RESPONSE");
  });

  it("returns 503 ANALYTICS_NOT_CONFIGURED when analytics config is missing or placeholder", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    process.env.ANALYTICS_SERVICE_URL = "";
    process.env.ANALYTICS_SERVICE_KEY = "replace-with-shared-service-key";

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("ANALYTICS_NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps non-503 HTTP errors from FastAPI to HTTP 502 ANALYTICS_UPSTREAM_ERROR without leaking secrets", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: "Upstream internal failure" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const res = await request(app)
      .get(`/api/v1/organizations/${orgId}/analytics/summary`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("ANALYTICS_UPSTREAM_ERROR");
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_KEY);
    expect(JSON.stringify(res.body)).not.toContain(TEST_ANALYTICS_URL);
    expect(JSON.stringify(res.body)).not.toContain("Upstream internal failure");
  });

  it("refuses to silently truncate when an organization exceeds 10,000 tasks", async () => {
    const oversizedList = Array.from({ length: ANALYTICS_MAX_TASKS + 1 }, (_, i) => ({
      id: `task-${i}`,
      organizationId: orgId,
      projectId,
      title: `Task ${i}`,
      description: "",
      status: "todo" as const,
      priority: "medium" as const,
      assignedTo: null,
      createdBy: owner.id,
      dueDate: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    vi.spyOn(taskRepo, "listTasksByOrg").mockResolvedValueOnce(oversizedList);

    await expect(
      getOrganizationAnalyticsSummary({ organizationId: orgId, organizationName: orgName })
    ).rejects.toMatchObject({
      statusCode: 422,
      code: "ANALYTICS_TASK_LIMIT_EXCEEDED",
    });
  });
});
