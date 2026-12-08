import crypto from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";

const app = createApp();
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

interface TestUser {
  id: string;
  email: string;
  accessToken: string;
}

function tag(): string {
  return crypto.randomUUID().slice(0, 8);
}

async function registerUser(label: string): Promise<TestUser> {
  const res = await request(app).post("/api/v1/auth/register").send({
    email: `vitest.comments.${label}.${tag()}@example.test`,
    fullName: `Comments ${label}`,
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

describe("Batch 2 Step A: Task Comments, Author Controls, Auditor Read-Only & Tenant Isolation", () => {
  let owner: TestUser;
  let member: TestUser;
  let auditor: TestUser;
  let outsider: TestUser;
  let leavingMember: TestUser;

  let orgId: string;
  let otherOrgId: string;
  let projectId: string;
  let taskId: string;
  let leavingMembershipId: string;

  beforeAll(async () => {
    [owner, member, auditor, outsider, leavingMember] = await Promise.all([
      registerUser("owner"),
      registerUser("member"),
      registerUser("auditor"),
      registerUser("outsider"),
      registerUser("leaving"),
    ]);

    const [orgRes, otherOrgRes] = await Promise.all([
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ name: "Comments Org", slug: `comments-${tag()}` }),
      request(app)
        .post("/api/v1/organizations")
        .set("Authorization", `Bearer ${outsider.accessToken}`)
        .send({ name: "Other Org", slug: `other-comments-${tag()}` }),
    ]);

    expect(orgRes.status).toBe(201);
    expect(otherOrgRes.status).toBe(201);
    orgId = orgRes.body.organization.id as string;
    otherOrgId = otherOrgRes.body.organization.id as string;
    createdOrgIds.push(orgId, otherOrgId);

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

    const addLeavingRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: leavingMember.email, role: "member" });
    expect(addLeavingRes.status).toBe(201);
    leavingMembershipId = addLeavingRes.body.member.id as string;

    const projRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Comments Project" });
    expect(projRes.status).toBe(201);
    projectId = projRes.body.project.id as string;

    const taskRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ projectId, title: "Discuss API rollout" });
    expect(taskRes.status).toBe(201);
    taskId = taskRes.body.task.id as string;
  }, 60_000);

  afterAll(async () => {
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

  it("allows author to create, edit, and delete own comment and rejects blank body", async () => {
    const badCreate = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ body: "   " });
    expect(badCreate.status).toBe(400);

    const createRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ body: "Initial review note" });
    expect(createRes.status).toBe(201);
    const commentId = createRes.body.comment.id as string;
    expect(createRes.body.comment.authorUserId).toBe(member.id);

    const editRes = await request(app)
      .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ body: "Updated review note" });
    expect(editRes.status).toBe(200);
    expect(editRes.body.comment.body).toBe("Updated review note");

    const deleteRes = await request(app)
      .delete(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${member.accessToken}`);
    expect(deleteRes.status).toBe(200);

    const listAfterDelete = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${member.accessToken}`);
    expect(listAfterDelete.status).toBe(200);
    expect(
      (listAfterDelete.body.comments as Array<{ id: string }>).some((c) => c.id === commentId)
    ).toBe(false);
  });

  it("blocks non-author (even org owner) from editing or deleting another member's comment with 403", async () => {
    const createRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ body: "Protected member comment" });
    expect(createRes.status).toBe(201);
    const commentId = createRes.body.comment.id as string;

    const ownerEdit = await request(app)
      .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ body: "Owner override attempt" });
    expect(ownerEdit.status).toBe(403);
    expect(ownerEdit.body.error.code).toBe("COMMENT_AUTHOR_REQUIRED");

    const ownerDelete = await request(app)
      .delete(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(ownerDelete.status).toBe(403);
    expect(ownerDelete.body.error.code).toBe("COMMENT_AUTHOR_REQUIRED");
  });

  it("allows auditor to read comments and blocks auditor create, edit, and delete with 403", async () => {
    const createRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ body: "Visible to auditor" });
    expect(createRes.status).toBe(201);
    const commentId = createRes.body.comment.id as string;

    const auditorList = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${auditor.accessToken}`);
    expect(auditorList.status).toBe(200);
    expect(
      (auditorList.body.comments as Array<{ id: string }>).some((c) => c.id === commentId)
    ).toBe(true);

    const auditorCreate = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${auditor.accessToken}`)
      .send({ body: "Auditor note" });
    expect(auditorCreate.status).toBe(403);

    const auditorEdit = await request(app)
      .patch(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${auditor.accessToken}`)
      .send({ body: "Auditor edit" });
    expect(auditorEdit.status).toBe(403);

    const auditorDelete = await request(app)
      .delete(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${auditor.accessToken}`);
    expect(auditorDelete.status).toBe(403);
  });

  it("blocks cross-tenant access to comments with 403 and 404", async () => {
    const crossList = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${outsider.accessToken}`);
    expect(crossList.status).toBe(403);

    const crossCreate = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${outsider.accessToken}`)
      .send({ body: "Cross-tenant attempt" });
    expect(crossCreate.status).toBe(403);

    const wrongOrgTask = await request(app)
      .get(`/api/v1/organizations/${otherOrgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${outsider.accessToken}`);
    expect(wrongOrgTask.status).toBe(404);
  });

  it("preserves comment history on member removal and sets authorUserId to null when user is deleted", async () => {
    const createRes = await request(app)
      .post(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${leavingMember.accessToken}`)
      .send({ body: "Keep after member leaves" });
    expect(createRes.status).toBe(201);
    const keptCommentId = createRes.body.comment.id as string;

    const removeMemberRes = await request(app)
      .delete(`/api/v1/organizations/${orgId}/members/${leavingMembershipId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(removeMemberRes.status).toBe(200);

    const listAfterMemberRemoval = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(listAfterMemberRemoval.status).toBe(200);
    const preserved = (
      listAfterMemberRemoval.body.comments as Array<{
        id: string;
        body: string;
        authorUserId: string | null;
      }>
    ).find((c) => c.id === keptCommentId);
    expect(preserved).toBeDefined();
    expect(preserved?.body).toBe("Keep after member leaves");

    await pool.query("DELETE FROM users WHERE id = $1", [leavingMember.id]);

    const listAfterUserDelete = await request(app)
      .get(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(listAfterUserDelete.status).toBe(200);
    const orphaned = (
      listAfterUserDelete.body.comments as Array<{
        id: string;
        body: string;
        authorUserId: string | null;
        authorFullName: string | null;
        authorEmail: string | null;
      }>
    ).find((c) => c.id === keptCommentId);
    expect(orphaned).toBeDefined();
    expect(orphaned?.body).toBe("Keep after member leaves");
    expect(orphaned?.authorUserId).toBeNull();
    expect(orphaned?.authorFullName).toBeNull();
    expect(orphaned?.authorEmail).toBeNull();
  });
});
