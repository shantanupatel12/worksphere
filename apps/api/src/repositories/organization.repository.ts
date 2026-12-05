import { pool } from "../db/pool.js";
import type { OrgRole, OrgStatus } from "../types/express.js";
import { recordActivityLog } from "./activityLog.repository.js";

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  status: OrgStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserOrganizationSummary extends OrganizationRecord {
  role: OrgRole;
}

export interface PlatformOrganizationSummary extends OrganizationRecord {
  memberCount: number;
}

export interface OrgMembershipContext {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: OrgStatus;
  role: OrgRole;
}

export interface MemberRecord {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  fullName: string;
  role: OrgRole;
  createdAt: Date;
  updatedAt: Date;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  status: OrgStatus;
  created_at: Date;
  updated_at: Date;
}

export async function findOrganizationMembership(
  organizationId: string,
  userId: string
): Promise<OrgMembershipContext | null> {
  const res = await pool.query<{
    organization_id: string;
    organization_name: string;
    organization_slug: string;
    organization_status: OrgStatus;
    role: OrgRole;
  }>(
    `
    SELECT
      o.id AS organization_id,
      o.name AS organization_name,
      o.slug AS organization_slug,
      o.status AS organization_status,
      m.role
    FROM memberships m
    INNER JOIN organizations o ON o.id = m.organization_id
    WHERE m.organization_id = $1 AND m.user_id = $2
    LIMIT 1
    `,
    [organizationId, userId]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    organizationSlug: row.organization_slug,
    organizationStatus: row.organization_status,
    role: row.role,
  };
}

export async function listOrganizationsForUser(
  userId: string
): Promise<UserOrganizationSummary[]> {
  const res = await pool.query<OrgRow & { role: OrgRole }>(
    `
    SELECT o.id, o.name, o.slug, o.status, o.created_at, o.updated_at, m.role
    FROM organizations o
    INNER JOIN memberships m ON m.organization_id = o.id
    WHERE m.user_id = $1
    ORDER BY o.created_at DESC
    `,
    [userId]
  );

  return res.rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function createOrganizationWithOwner(input: {
  name: string;
  slug: string;
  ownerUserId: string;
}): Promise<UserOrganizationSummary> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const orgRes = await client.query<OrgRow>(
      `
      INSERT INTO organizations (name, slug)
      VALUES ($1, $2)
      RETURNING id, name, slug, status, created_at, updated_at
      `,
      [input.name.trim(), input.slug.trim().toLowerCase()]
    );

    const org = orgRes.rows[0]!;

    await client.query(
      `
      INSERT INTO memberships (organization_id, user_id, role)
      VALUES ($1, $2, 'owner')
      `,
      [org.id, input.ownerUserId]
    );

    await recordActivityLog(
      {
        organizationId: org.id,
        actorUserId: input.ownerUserId,
        entityType: "organization",
        entityId: org.id,
        action: "organization.created",
        metadata: { slug: org.slug },
      },
      client
    );

    await client.query("COMMIT");

    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      status: org.status,
      role: "owner",
      createdAt: org.created_at,
      updatedAt: org.updated_at,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function findOrganizationById(
  organizationId: string
): Promise<OrganizationRecord | null> {
  const res = await pool.query<OrgRow>(
    `
    SELECT id, name, slug, status, created_at, updated_at
    FROM organizations
    WHERE id = $1
    LIMIT 1
    `,
    [organizationId]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function updateOrganizationName(input: {
  organizationId: string;
  name: string;
  actorUserId: string;
}): Promise<OrganizationRecord | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<OrgRow>(
      `
      UPDATE organizations
      SET name = $1
      WHERE id = $2
      RETURNING id, name, slug, status, created_at, updated_at
      `,
      [input.name.trim(), input.organizationId]
    );

    const row = res.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }

    await recordActivityLog(
      {
        organizationId: row.id,
        actorUserId: input.actorUserId,
        entityType: "organization",
        entityId: row.id,
        action: "organization.updated",
        metadata: { name: row.name },
      },
      client
    );

    await client.query("COMMIT");

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listMembersByOrg(organizationId: string): Promise<MemberRecord[]> {
  const res = await pool.query<{
    id: string;
    organization_id: string;
    user_id: string;
    email: string;
    full_name: string;
    role: OrgRole;
    created_at: Date;
    updated_at: Date;
  }>(
    `
    SELECT
      m.id,
      m.organization_id,
      m.user_id,
      u.email,
      u.full_name,
      m.role,
      m.created_at,
      m.updated_at
    FROM memberships m
    INNER JOIN users u ON u.id = m.user_id
    WHERE m.organization_id = $1
    ORDER BY m.created_at ASC
    `,
    [organizationId]
  );

  return res.rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function addMemberToOrg(input: {
  organizationId: string;
  userId: string;
  email: string;
  fullName: string;
  role: OrgRole;
  actorUserId: string;
}): Promise<MemberRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<{
      id: string;
      organization_id: string;
      user_id: string;
      role: OrgRole;
      created_at: Date;
      updated_at: Date;
    }>(
      `
      INSERT INTO memberships (organization_id, user_id, role)
      VALUES ($1, $2, $3)
      RETURNING id, organization_id, user_id, role, created_at, updated_at
      `,
      [input.organizationId, input.userId, input.role]
    );

    const row = res.rows[0]!;

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "membership",
        entityId: row.id,
        action: "membership.added",
        metadata: { userId: input.userId, role: input.role },
      },
      client
    );

    await client.query("COMMIT");

    return {
      id: row.id,
      organizationId: row.organization_id,
      userId: row.user_id,
      email: input.email,
      fullName: input.fullName,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateMemberRoleInOrg(input: {
  organizationId: string;
  memberId: string;
  role: OrgRole;
  actorUserId: string;
}): Promise<{ status: "updated"; member: MemberRecord } | { status: "not_found" } | { status: "last_owner" }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Lock current owners in this org to prevent concurrent demotion of the last owner
    const ownersRes = await client.query<{ id: string }>(
      `
      SELECT id
      FROM memberships
      WHERE organization_id = $1 AND role = 'owner'
      FOR UPDATE
      `,
      [input.organizationId]
    );

    const targetRes = await client.query<{
      id: string;
      user_id: string;
      role: OrgRole;
    }>(
      `
      SELECT id, user_id, role
      FROM memberships
      WHERE id = $1 AND organization_id = $2
      FOR UPDATE
      `,
      [input.memberId, input.organizationId]
    );

    const target = targetRes.rows[0];
    if (!target) {
      await client.query("ROLLBACK");
      return { status: "not_found" };
    }

    if (target.role === "owner" && input.role !== "owner" && ownersRes.rows.length <= 1) {
      await client.query("ROLLBACK");
      return { status: "last_owner" };
    }

    const updatedRes = await client.query<{
      id: string;
      organization_id: string;
      user_id: string;
      role: OrgRole;
      created_at: Date;
      updated_at: Date;
    }>(
      `
      UPDATE memberships
      SET role = $1
      WHERE id = $2 AND organization_id = $3
      RETURNING id, organization_id, user_id, role, created_at, updated_at
      `,
      [input.role, input.memberId, input.organizationId]
    );

    const updated = updatedRes.rows[0]!;

    const userRes = await client.query<{ email: string; full_name: string }>(
      "SELECT email, full_name FROM users WHERE id = $1",
      [updated.user_id]
    );

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "membership",
        entityId: updated.id,
        action: "membership.role_updated",
        metadata: { previousRole: target.role, newRole: input.role },
      },
      client
    );

    await client.query("COMMIT");

    const user = userRes.rows[0]!;
    return {
      status: "updated",
      member: {
        id: updated.id,
        organizationId: updated.organization_id,
        userId: updated.user_id,
        email: user.email,
        fullName: user.full_name,
        role: updated.role,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteMemberInOrg(input: {
  organizationId: string;
  memberId: string;
  actorUserId: string;
}): Promise<{ status: "deleted" } | { status: "not_found" } | { status: "last_owner" }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const ownersRes = await client.query<{ id: string }>(
      `
      SELECT id
      FROM memberships
      WHERE organization_id = $1 AND role = 'owner'
      FOR UPDATE
      `,
      [input.organizationId]
    );

    const targetRes = await client.query<{ id: string; user_id: string; role: OrgRole }>(
      `
      SELECT id, user_id, role
      FROM memberships
      WHERE id = $1 AND organization_id = $2
      FOR UPDATE
      `,
      [input.memberId, input.organizationId]
    );

    const target = targetRes.rows[0];
    if (!target) {
      await client.query("ROLLBACK");
      return { status: "not_found" };
    }

    if (target.role === "owner" && ownersRes.rows.length <= 1) {
      await client.query("ROLLBACK");
      return { status: "last_owner" };
    }

    const unassignedTasksRes = await client.query<{ id: string; version: number }>(
      `
      UPDATE tasks
      SET assigned_to = NULL,
          version = version + 1
      WHERE organization_id = $1 AND assigned_to = $2
      RETURNING id, version
      `,
      [input.organizationId, target.user_id]
    );

    for (const task of unassignedTasksRes.rows) {
      await recordActivityLog(
        {
          organizationId: input.organizationId,
          actorUserId: input.actorUserId,
          entityType: "task",
          entityId: task.id,
          action: "task.updated",
          metadata: {
            version: task.version,
            assignedTo: null,
            reason: "member_removed",
            removedUserId: target.user_id,
            removedMemberId: target.id,
          },
        },
        client
      );
    }

    await client.query(
      `
      DELETE FROM memberships
      WHERE id = $1 AND organization_id = $2
      `,
      [input.memberId, input.organizationId]
    );

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "membership",
        entityId: target.id,
        action: "membership.removed",
        metadata: {
          userId: target.user_id,
          role: target.role,
          unassignedTaskCount: unassignedTasksRes.rows.length,
        },
      },
      client
    );

    await client.query("COMMIT");
    return { status: "deleted" };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listAllOrganizationsForPlatform(
  limit: number,
  offset: number
): Promise<PlatformOrganizationSummary[]> {
  const res = await pool.query<OrgRow & { member_count: string }>(
    `
    SELECT
      o.id,
      o.name,
      o.slug,
      o.status,
      o.created_at,
      o.updated_at,
      COUNT(m.id)::text AS member_count
    FROM organizations o
    LEFT JOIN memberships m ON m.organization_id = o.id
    GROUP BY o.id
    ORDER BY o.created_at DESC
    LIMIT $1 OFFSET $2
    `,
    [limit, offset]
  );

  return res.rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    memberCount: Number(row.member_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function updateOrganizationStatusForPlatform(input: {
  organizationId: string;
  status: OrgStatus;
  actorUserId: string;
}): Promise<OrganizationRecord | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<OrgRow>(
      `
      UPDATE organizations
      SET status = $1
      WHERE id = $2
      RETURNING id, name, slug, status, created_at, updated_at
      `,
      [input.status, input.organizationId]
    );

    const row = res.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }

    await recordActivityLog(
      {
        organizationId: row.id,
        actorUserId: input.actorUserId,
        entityType: "organization",
        entityId: row.id,
        action: "organization.status_updated",
        metadata: { status: row.status, byPlatformAdmin: true },
      },
      client
    );

    await client.query("COMMIT");

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
