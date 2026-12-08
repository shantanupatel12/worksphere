import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";

export type ActivityEntityType =
  | "organization"
  | "membership"
  | "project"
  | "task"
  | "notification_job"
  | "comment";

export interface ActivityLogRecord {
  id: string;
  organizationId: string;
  actorUserId: string | null;
  entityType: ActivityEntityType;
  entityId: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

interface ActivityLogRow {
  id: string;
  organization_id: string;
  actor_user_id: string | null;
  entity_type: ActivityEntityType;
  entity_id: string;
  action: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

function mapRow(row: ActivityLogRow): ActivityLogRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    actorUserId: row.actor_user_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    metadata: row.metadata,
    createdAt: row.created_at,
  };
}

export async function recordActivityLog(
  input: {
    organizationId: string;
    actorUserId: string | null;
    entityType: ActivityEntityType;
    entityId: string;
    action: string;
    metadata?: Record<string, unknown>;
  },
  client?: PoolClient
): Promise<ActivityLogRecord> {
  const executor = client ?? pool;
  const res = await executor.query<ActivityLogRow>(
    `
    INSERT INTO activity_logs (organization_id, actor_user_id, entity_type, entity_id, action, metadata)
    VALUES ($1, $2, $3, $4, $5, $6::jsonb)
    RETURNING id, organization_id, actor_user_id, entity_type, entity_id, action, metadata, created_at
    `,
    [
      input.organizationId,
      input.actorUserId,
      input.entityType,
      input.entityId,
      input.action,
      JSON.stringify(input.metadata ?? {}),
    ]
  );

  return mapRow(res.rows[0]!);
}

export async function listActivityLogsByOrg(
  organizationId: string,
  limit: number,
  offset: number
): Promise<ActivityLogRecord[]> {
  const res = await pool.query<ActivityLogRow>(
    `
    SELECT id, organization_id, actor_user_id, entity_type, entity_id, action, metadata, created_at
    FROM activity_logs
    WHERE organization_id = $1
    ORDER BY created_at DESC
    LIMIT $2 OFFSET $3
    `,
    [organizationId, limit, offset]
  );

  return res.rows.map(mapRow);
}
