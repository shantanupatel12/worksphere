import { pool } from "../db/pool.js";
import { recordActivityLog } from "./activityLog.repository.js";

export type ProjectStatus = "active" | "completed" | "archived";

export interface ProjectRecord {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectRow {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

function mapRow(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listProjectsByOrg(input: {
  organizationId: string;
  status?: ProjectStatus;
  limit: number;
  offset: number;
}): Promise<ProjectRecord[]> {
  const res = await pool.query<ProjectRow>(
    `
    SELECT id, organization_id, name, description, status, created_by, created_at, updated_at
    FROM projects
    WHERE organization_id = $1
      AND ($2::varchar IS NULL OR status = $2)
    ORDER BY created_at DESC
    LIMIT $3 OFFSET $4
    `,
    [input.organizationId, input.status ?? null, input.limit, input.offset]
  );

  return res.rows.map(mapRow);
}

export async function findProjectByIdInOrg(
  organizationId: string,
  projectId: string
): Promise<ProjectRecord | null> {
  const res = await pool.query<ProjectRow>(
    `
    SELECT id, organization_id, name, description, status, created_by, created_at, updated_at
    FROM projects
    WHERE id = $1 AND organization_id = $2
    LIMIT 1
    `,
    [projectId, organizationId]
  );

  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function createProjectInOrg(input: {
  organizationId: string;
  name: string;
  description: string;
  createdBy: string;
}): Promise<ProjectRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<ProjectRow>(
      `
      INSERT INTO projects (organization_id, name, description, created_by)
      VALUES ($1, $2, $3, $4)
      RETURNING id, organization_id, name, description, status, created_by, created_at, updated_at
      `,
      [input.organizationId, input.name.trim(), input.description.trim(), input.createdBy]
    );

    const project = mapRow(res.rows[0]!);

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.createdBy,
        entityType: "project",
        entityId: project.id,
        action: "project.created",
        metadata: { name: project.name },
      },
      client
    );

    await client.query("COMMIT");
    return project;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateProjectInOrg(input: {
  organizationId: string;
  projectId: string;
  name?: string;
  description?: string;
  status?: ProjectStatus;
  actorUserId: string;
}): Promise<ProjectRecord | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<ProjectRow>(
      `
      UPDATE projects
      SET
        name = COALESCE($3, name),
        description = COALESCE($4, description),
        status = COALESCE($5, status)
      WHERE id = $1 AND organization_id = $2
      RETURNING id, organization_id, name, description, status, created_by, created_at, updated_at
      `,
      [
        input.projectId,
        input.organizationId,
        input.name !== undefined ? input.name.trim() : null,
        input.description !== undefined ? input.description.trim() : null,
        input.status ?? null,
      ]
    );

    const row = res.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }

    const project = mapRow(row);

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "project",
        entityId: project.id,
        action: "project.updated",
        metadata: { status: project.status, name: project.name },
      },
      client
    );

    await client.query("COMMIT");
    return project;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
