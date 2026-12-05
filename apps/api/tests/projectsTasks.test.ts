import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";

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

describe("Day 4: Projects, Tasks, Role Permissions, Tenant Isolation & Optimistic Concurrency", () => {
  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await pool.query("DELETE FROM organizations WHERE id = ANY($1::uuid[])", [createdOrgIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
    }
    await closePool();
  });

  it("enforces role permissions for owner, project_manager, member, and read-only auditor", async () => {
    const [owner, pm, member, auditor] = await Promise.all([
      registerUser("p4-owner"),
      registerUser("p4-pm"),
      registerUser("p4-member"),
      registerUser("p4-auditor"),
    ]);

    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Day4 RBAC Org", slug: `day4-rbac-${tag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ email: pm.email, role: "project_manager" }),
      request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ email: member.email, role: "member" }),
      request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ email: auditor.email, role: "auditor" }),
    ]);

    // PM can create and update a project
    const createProjRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set("Authorization", `Bearer ${pm.accessToken}`)
      .send({ name: "Platform Launch", description: "Core launch milestones" });
    expect(createProjRes.status).toBe(201);
    const projectId = createProjRes.body.project.id as string;

    // Member & Auditor cannot create or update projects
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgId}/projects`)
          .set("Authorization", `Bearer ${member.accessToken}`)
          .send({ name: "Member Project" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}/projects/${projectId}`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
          .send({ status: "archived" })
      ).status
    ).toBe(403);

    // PM creates task assigned to member
    const createTaskRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks`)
      .set("Authorization", `Bearer ${pm.accessToken}`)
      .send({
        projectId,
        title: "Build task API",
        priority: "high",
        assignedTo: member.id,
      });
    expect(createTaskRes.status).toBe(201);
    expect(createTaskRes.body.task.version).toBe(1);
    const taskId = createTaskRes.body.task.id as string;

    // Member cannot create tasks or reassign assignedTo
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgId}/tasks`)
          .set("Authorization", `Bearer ${member.accessToken}`)
          .send({ projectId, title: "Unauthorized Task" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
          .set("Authorization", `Bearer ${member.accessToken}`)
          .send({ version: 1, assignedTo: owner.id })
      ).status
    ).toBe(403);

    // Member CAN update task status with valid version
    const memberUpdateRes = await request(app)
      .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ version: 1, status: "in_progress" });
    expect(memberUpdateRes.status).toBe(200);
    expect(memberUpdateRes.body.task.status).toBe("in_progress");
    expect(memberUpdateRes.body.task.version).toBe(2);

    // Auditor can read projects & tasks, but cannot mutate tasks
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/projects`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/tasks?projectId=${projectId}&status=in_progress`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
          .send({ version: 2, status: "done" })
      ).status
    ).toBe(403);
  });

  it("blocks cross-tenant access to projects, tasks, and task assignments", async () => {
    const [ownerA, ownerB] = await Promise.all([
      registerUser("iso-a"),
      registerUser("iso-b"),
    ]);

    const [orgARes, orgBRes] = await Promise.all([
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${ownerA.accessToken}`)
        .send({ name: "Tenant A", slug: `ten-a-${tag()}` }),
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${ownerB.accessToken}`)
        .send({ name: "Tenant B", slug: `ten-b-${tag()}` }),
    ]);
    const orgAId = orgARes.body.organization.id as string;
    const orgBId = orgBRes.body.organization.id as string;
    createdOrgIds.push(orgAId, orgBId);

    const projBRes = await request(app)
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set("Authorization", `Bearer ${ownerB.accessToken}`)
      .send({ name: "Secret Beta Project" });
    expect(projBRes.status).toBe(201);
    const projBId = projBRes.body.project.id as string;

    const taskBRes = await request(app)
      .post(`/api/v1/organizations/${orgBId}/tasks`)
      .set("Authorization", `Bearer ${ownerB.accessToken}`)
      .send({ projectId: projBId, title: "Secret Beta Task" });
    expect(taskBRes.status).toBe(201);
    const taskBId = taskBRes.body.task.id as string;

    // Owner A cannot access Org B's project/task routes
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgBId}/projects/${projBId}`)
          .set("Authorization", `Bearer ${ownerA.accessToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgBId}/tasks/${taskBId}`)
          .set("Authorization", `Bearer ${ownerA.accessToken}`)
          .send({ version: 1, title: "Tampered" })
      ).status
    ).toBe(403);

    // Owner A cannot use Org B's projectId or taskId under Org A's URL
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgAId}/tasks`)
          .set("Authorization", `Bearer ${ownerA.accessToken}`)
          .send({ projectId: projBId, title: "Cross-tenant Task" })
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgAId}/tasks/${taskBId}`)
          .set("Authorization", `Bearer ${ownerA.accessToken}`)
      ).status
    ).toBe(404);

    // Owner A cannot assign an Org A task to Owner B (non-member of Org A)
    const projARes = await request(app)
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ name: "Alpha Project" });
    const projAId = projARes.body.project.id as string;

    const crossAssignee = await request(app)
      .post(`/api/v1/organizations/${orgAId}/tasks`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ projectId: projAId, title: "Bad Assignee", assignedTo: ownerB.id });
    expect(crossAssignee.status).toBe(400);
    expect(crossAssignee.body.error.code).toBe("INVALID_ASSIGNEE");
  });

  it("prevents silent overwrites on stale or concurrent task updates with HTTP 409", async () => {
    const owner = await registerUser("conc-owner");
    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Concurrency Org", slug: `conc-${tag()}` });
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    const projRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Concurrency Project" });
    const projectId = projRes.body.project.id as string;

    const taskRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ projectId, title: "Initial Title" });
    const taskId = taskRes.body.task.id as string;
    expect(taskRes.body.task.version).toBe(1);

    // Two concurrent updates both carrying version: 1 -> exactly one 200 and one 409
    const [res1, res2] = await Promise.all([
      request(app)
        .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ version: 1, title: "Update One", status: "in_progress" }),
      request(app)
        .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ version: 1, title: "Update Two", status: "done" }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const conflictRes = res1.status === 409 ? res1 : res2;
    const winnerRes = res1.status === 200 ? res1 : res2;
    expect(conflictRes.body.error.code).toBe("VERSION_CONFLICT");
    expect(conflictRes.body.error.details.currentVersion).toBe(2);
    expect(winnerRes.body.task.version).toBe(2);

    // Subsequent stale update using version: 1 still returns 409 and preserves winner's title
    const staleRetry = await request(app)
      .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ version: 1, title: "Stale Overwrite" });
    expect(staleRetry.status).toBe(409);

    const fetched = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.task.title).toBe(winnerRes.body.task.title);
    expect(fetched.body.task.version).toBe(2);
  });

  it("unassigns only same-tenant tasks and preserves history when removing a member with assigned tasks", async () => {
    const [ownerA, ownerB, sharedMember] = await Promise.all([
      registerUser("rem-owner-a"),
      registerUser("rem-owner-b"),
      registerUser("rem-shared"),
    ]);

    const [orgARes, orgBRes] = await Promise.all([
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${ownerA.accessToken}`)
        .send({ name: "Remove Org A", slug: `rem-a-${tag()}` }),
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${ownerB.accessToken}`)
        .send({ name: "Remove Org B", slug: `rem-b-${tag()}` }),
    ]);
    const orgAId = orgARes.body.organization.id as string;
    const orgBId = orgBRes.body.organization.id as string;
    createdOrgIds.push(orgAId, orgBId);

    const [addARes, addBRes] = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgAId}/members`)
        .set("Authorization", `Bearer ${ownerA.accessToken}`)
        .send({ email: sharedMember.email, role: "member" }),
      request(app)
        .post(`/api/v1/organizations/${orgBId}/members`)
        .set("Authorization", `Bearer ${ownerB.accessToken}`)
        .send({ email: sharedMember.email, role: "member" }),
    ]);
    expect(addARes.status).toBe(201);
    expect(addBRes.status).toBe(201);
    const memberAId = addARes.body.member.id as string;

    const [projARes, projBRes] = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgAId}/projects`)
        .set("Authorization", `Bearer ${ownerA.accessToken}`)
        .send({ name: "Proj A" }),
      request(app)
        .post(`/api/v1/organizations/${orgBId}/projects`)
        .set("Authorization", `Bearer ${ownerB.accessToken}`)
        .send({ name: "Proj B" }),
    ]);
    const projAId = projARes.body.project.id as string;
    const projBId = projBRes.body.project.id as string;

    const [taskARes, taskBRes] = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${orgAId}/tasks`)
        .set("Authorization", `Bearer ${ownerA.accessToken}`)
        .send({ projectId: projAId, title: "Org A Assigned Task", assignedTo: sharedMember.id }),
      request(app)
        .post(`/api/v1/organizations/${orgBId}/tasks`)
        .set("Authorization", `Bearer ${ownerB.accessToken}`)
        .send({ projectId: projBId, title: "Org B Assigned Task", assignedTo: sharedMember.id }),
    ]);
    expect(taskARes.status).toBe(201);
    expect(taskBRes.status).toBe(201);
    const taskAId = taskARes.body.task.id as string;
    const taskBId = taskBRes.body.task.id as string;

    // Removing sharedMember from Org A must succeed (200) instead of failing with FK 500
    const removeRes = await request(app)
      .delete(`/api/v1/organizations/${orgAId}/members/${memberAId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(removeRes.status).toBe(200);

    // Org A task is preserved, unassigned, and version incremented (1 -> 2)
    const fetchedTaskA = await request(app)
      .get(`/api/v1/organizations/${orgAId}/tasks/${taskAId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(fetchedTaskA.status).toBe(200);
    expect(fetchedTaskA.body.task.assignedTo).toBeNull();
    expect(fetchedTaskA.body.task.version).toBe(2);

    // Org A activity logs record both task unassignment and membership removal
    const activityARes = await request(app)
      .get(`/api/v1/organizations/${orgAId}/activity?limit=25&offset=0`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(activityARes.status).toBe(200);
    const logs = activityARes.body.activityLogs as Array<{
      entityType: string;
      entityId: string;
      action: string;
      metadata: Record<string, unknown>;
    }>;
    expect(
      logs.some(
        (l) =>
          l.entityType === "task" &&
          l.entityId === taskAId &&
          l.action === "task.updated" &&
          l.metadata.reason === "member_removed" &&
          l.metadata.assignedTo === null &&
          l.metadata.version === 2
      )
    ).toBe(true);
    expect(
      logs.some(
        (l) =>
          l.entityType === "membership" &&
          l.entityId === memberAId &&
          l.action === "membership.removed" &&
          l.metadata.unassignedTaskCount === 1
      )
    ).toBe(true);

    // Removed user loses Org A access immediately
    const removedAccessA = await request(app)
      .get(`/api/v1/organizations/${orgAId}/tasks`)
      .set("Authorization", `Bearer ${sharedMember.accessToken}`);
    expect(removedAccessA.status).toBe(403);

    // Org B membership and assigned task remain completely untouched
    const fetchedTaskB = await request(app)
      .get(`/api/v1/organizations/${orgBId}/tasks/${taskBId}`)
      .set("Authorization", `Bearer ${sharedMember.accessToken}`);
    expect(fetchedTaskB.status).toBe(200);
    expect(fetchedTaskB.body.task.assignedTo).toBe(sharedMember.id);
    expect(fetchedTaskB.body.task.version).toBe(1);

    // Last owner protection remains enforced
    const membersARes = await request(app)
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    const ownerAMembershipId = membersARes.body.members[0].id as string;
    const removeLastOwner = await request(app)
      .delete(`/api/v1/organizations/${orgAId}/members/${ownerAMembershipId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(removeLastOwner.status).toBe(400);
    expect(removeLastOwner.body.error.code).toBe("LAST_OWNER_REQUIRED");
  });
});
