import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";

const app = createApp();
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

function uniqueTag(): string {
  return crypto.randomUUID().slice(0, 8);
}

async function registerUser(tag: string) {
  const email = `vitest.${tag}.${uniqueTag()}@example.test`;
  const res = await request(app).post("/api/v1/auth/register").send({
    email,
    fullName: `User ${tag}`,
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

describe("Day 3: Multi-Tenant Isolation, Organization Roles & Platform Admin", () => {
  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await pool.query("DELETE FROM organizations WHERE id = ANY($1::uuid[])", [createdOrgIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
    }
    await closePool();
  });

  it("enforces authentication on organization and platform routes", async () => {
    const fakeOrgId = crypto.randomUUID();

    const unauthOrgs = await request(app).get("/api/v1/organizations");
    expect(unauthOrgs.status).toBe(401);

    const unauthOrgDetail = await request(app).get(`/api/v1/organizations/${fakeOrgId}`);
    expect(unauthOrgDetail.status).toBe(401);

    const unauthPlatform = await request(app).get("/api/v1/platform/organizations");
    expect(unauthPlatform.status).toBe(401);
  });

  it("enforces strict cross-tenant isolation between organizations", async () => {
    const ownerA = await registerUser("owner-a");
    const ownerB = await registerUser("owner-b");

    const orgARes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ name: "Company Alpha", slug: `alpha-${uniqueTag()}` });
    expect(orgARes.status).toBe(201);
    const orgAId = orgARes.body.organization.id as string;
    createdOrgIds.push(orgAId);

    const orgBRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${ownerB.accessToken}`)
      .send({ name: "Company Beta", slug: `beta-${uniqueTag()}` });
    expect(orgBRes.status).toBe(201);
    const orgBId = orgBRes.body.organization.id as string;
    createdOrgIds.push(orgBId);

    // Owner A lists only Org A
    const listARes = await request(app)
      .get("/api/v1/organizations")
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(listARes.status).toBe(200);
    const orgAIds = listARes.body.organizations.map((o: { id: string }) => o.id);
    expect(orgAIds).toContain(orgAId);
    expect(orgAIds).not.toContain(orgBId);

    // Owner A cannot read, update, add members to, or view activity of Org B
    const crossRead = await request(app)
      .get(`/api/v1/organizations/${orgBId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(crossRead.status).toBe(403);
    expect(crossRead.body.error.code).toBe("ORG_ACCESS_DENIED");

    const crossUpdate = await request(app)
      .patch(`/api/v1/organizations/${orgBId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ name: "Hacked Beta" });
    expect(crossUpdate.status).toBe(403);

    const crossMembers = await request(app)
      .get(`/api/v1/organizations/${orgBId}/members`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(crossMembers.status).toBe(403);

    const crossAddMember = await request(app)
      .post(`/api/v1/organizations/${orgBId}/members`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ email: ownerA.email, role: "owner" });
    expect(crossAddMember.status).toBe(403);

    const crossActivity = await request(app)
      .get(`/api/v1/organizations/${orgBId}/activity`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(crossActivity.status).toBe(403);

    // Owner A passing Org B's memberId under Org A's URL must fail with 404 (not affect Org B)
    const orgBMembersRes = await request(app)
      .get(`/api/v1/organizations/${orgBId}/members`)
      .set("Authorization", `Bearer ${ownerB.accessToken}`);
    expect(orgBMembersRes.status).toBe(200);
    const orgBMemberId = orgBMembersRes.body.members[0].id as string;

    const crossMemberPatch = await request(app)
      .patch(`/api/v1/organizations/${orgAId}/members/${orgBMemberId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`)
      .send({ role: "member" });
    expect(crossMemberPatch.status).toBe(404);

    const crossMemberDelete = await request(app)
      .delete(`/api/v1/organizations/${orgAId}/members/${orgBMemberId}`)
      .set("Authorization", `Bearer ${ownerA.accessToken}`);
    expect(crossMemberDelete.status).toBe(404);
  });

  it("enforces owner, project_manager, member, and read-only auditor permissions", async () => {
    const [owner, pm, member, auditor] = await Promise.all([
      registerUser("role-owner"),
      registerUser("role-pm"),
      registerUser("role-member"),
      registerUser("role-auditor"),
    ]);

    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "RBAC Org", slug: `rbac-${uniqueTag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    // Owner adds PM, Member, and Auditor
    const addPm = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: pm.email, role: "project_manager" });
    expect(addPm.status).toBe(201);

    const addMember = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: member.email, role: "member" });
    expect(addMember.status).toBe(201);
    const memberRecordId = addMember.body.member.id as string;

    const addAuditor = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ email: auditor.email, role: "auditor" });
    expect(addAuditor.status).toBe(201);

    // Owner can update org and change member roles, but cannot demote last owner
    const ownerUpdateOrg = await request(app)
      .patch(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "RBAC Org Renamed" });
    expect(ownerUpdateOrg.status).toBe(200);
    expect(ownerUpdateOrg.body.organization.name).toBe("RBAC Org Renamed");

    const ownerMembersRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    const ownerMembership = ownerMembersRes.body.members.find(
      (m: { userId: string }) => m.userId === owner.id
    );

    const demoteLastOwner = await request(app)
      .patch(`/api/v1/organizations/${orgId}/members/${ownerMembership.id}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ role: "member" });
    expect(demoteLastOwner.status).toBe(400);
    expect(demoteLastOwner.body.error.code).toBe("LAST_OWNER_REQUIRED");

    // Project Manager: can read org, members, activity; cannot mutate org or memberships
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/activity`)
          .set("Authorization", `Bearer ${pm.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}`)
          .set("Authorization", `Bearer ${pm.accessToken}`)
          .send({ name: "PM Rename" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgId}/members`)
          .set("Authorization", `Bearer ${pm.accessToken}`)
          .send({ email: member.email, role: "owner" })
      ).status
    ).toBe(403);

    // Member: can read org & members; cannot read audit activity or perform admin actions
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}`)
          .set("Authorization", `Bearer ${member.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/activity`)
          .set("Authorization", `Bearer ${member.accessToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}/members/${memberRecordId}`)
          .set("Authorization", `Bearer ${member.accessToken}`)
          .send({ role: "owner" })
      ).status
    ).toBe(403);

    // Auditor: read-only on org, members, activity; blocked from all mutations
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/members`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/activity`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${orgId}`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
          .send({ name: "Auditor Write" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/organizations/${orgId}/members`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
          .send({ email: member.email, role: "auditor" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${orgId}/members/${memberRecordId}`)
          .set("Authorization", `Bearer ${auditor.accessToken}`)
      ).status
    ).toBe(403);

    // Owner removes member successfully
    const removeRes = await request(app)
      .delete(`/api/v1/organizations/${orgId}/members/${memberRecordId}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
    expect(removeRes.status).toBe(200);

    // Removed member immediately loses access
    const removedAccess = await request(app)
      .get(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${member.accessToken}`);
    expect(removedAccess.status).toBe(403);
  });

  it("keeps platform_admin separate from org roles and restricts /api/v1/platform to platform_admin", async () => {
    const regularUser = await registerUser("regular");
    const adminUser = await registerUser("padmin");

    await pool.query("UPDATE users SET platform_role = 'platform_admin' WHERE id = $1", [
      adminUser.id,
    ]);

    const orgRes = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${regularUser.accessToken}`)
      .send({ name: "Tenant Org", slug: `tenant-${uniqueTag()}` });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;
    createdOrgIds.push(orgId);

    // Regular user cannot call platform endpoints
    const nonAdminList = await request(app)
      .get("/api/v1/platform/organizations")
      .set("Authorization", `Bearer ${regularUser.accessToken}`);
    expect(nonAdminList.status).toBe(403);
    expect(nonAdminList.body.error.code).toBe("PLATFORM_ADMIN_REQUIRED");

    const nonAdminSuspend = await request(app)
      .patch(`/api/v1/platform/organizations/${orgId}/status`)
      .set("Authorization", `Bearer ${regularUser.accessToken}`)
      .send({ status: "suspended" });
    expect(nonAdminSuspend.status).toBe(403);

    // Platform admin can list all orgs and suspend/reactivate an org
    const adminList = await request(app)
      .get("/api/v1/platform/organizations")
      .set("Authorization", `Bearer ${adminUser.accessToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.organizations.some((o: { id: string }) => o.id === orgId)).toBe(true);

    // Platform admin WITHOUT membership in Tenant Org cannot access tenant-scoped org routes
    const adminTenantRead = await request(app)
      .get(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${adminUser.accessToken}`);
    expect(adminTenantRead.status).toBe(403);
    expect(adminTenantRead.body.error.code).toBe("ORG_ACCESS_DENIED");

    // Platform admin suspends org -> owner access is blocked until reactivated
    const suspendRes = await request(app)
      .patch(`/api/v1/platform/organizations/${orgId}/status`)
      .set("Authorization", `Bearer ${adminUser.accessToken}`)
      .send({ status: "suspended" });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.organization.status).toBe("suspended");

    const ownerWhileSuspended = await request(app)
      .get(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${regularUser.accessToken}`);
    expect(ownerWhileSuspended.status).toBe(403);
    expect(ownerWhileSuspended.body.error.code).toBe("ORG_SUSPENDED");

    const reactivateRes = await request(app)
      .patch(`/api/v1/platform/organizations/${orgId}/status`)
      .set("Authorization", `Bearer ${adminUser.accessToken}`)
      .send({ status: "active" });
    expect(reactivateRes.status).toBe(200);

    const ownerAfterReactivate = await request(app)
      .get(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${regularUser.accessToken}`);
    expect(ownerAfterReactivate.status).toBe(200);
  });
});
