import { pool } from "../db/pool.js";
import { recordActivityLog } from "./activityLog.repository.js";
import { enqueueNotificationJob } from "./notification.repository.js";

export type TaskStatus = "todo" | "in_progress" | "in_review" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface TaskRecord {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: string | null;
  createdBy: string;
  dueDate: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

interface TaskRow {
  id: string;
  organization_id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string | null;
  created_by: string;
  due_date: Date | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

function mapRow(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assignedTo: row.assigned_to,
    createdBy: row.created_by,
    dueDate: row.due_date,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listTasksByOrg(input: {
  organizationId: string;
  projectId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string;
  limit: number;
  offset: number;
}): Promise<TaskRecord[]> {
  const res = await pool.query<TaskRow>(
    `
    SELECT id, organization_id, project_id, title, description, status, priority,
           assigned_to, created_by, due_date, version, created_at, updated_at
    FROM tasks
    WHERE organization_id = $1
      AND ($2::uuid IS NULL OR project_id = $2)
      AND ($3::varchar IS NULL OR status = $3)
      AND ($4::varchar IS NULL OR priority = $4)
      AND ($5::uuid IS NULL OR assigned_to = $5)
    ORDER BY created_at DESC
    LIMIT $6 OFFSET $7
    `,
    [
      input.organizationId,
      input.projectId ?? null,
      input.status ?? null,
      input.priority ?? null,
      input.assignedTo ?? null,
      input.limit,
      input.offset,
    ]
  );

  return res.rows.map(mapRow);
}

export async function findTaskByIdInOrg(
  organizationId: string,
  taskId: string
): Promise<TaskRecord | null> {
  const res = await pool.query<TaskRow>(
    `
    SELECT id, organization_id, project_id, title, description, status, priority,
           assigned_to, created_by, due_date, version, created_at, updated_at
    FROM tasks
    WHERE id = $1 AND organization_id = $2
    LIMIT 1
    `,
    [taskId, organizationId]
  );

  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function createTaskInOrg(input: {
  organizationId: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: string | null;
  createdBy: string;
  dueDate: Date | null;
}): Promise<TaskRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query<TaskRow>(
      `
      INSERT INTO tasks (
        organization_id, project_id, title, description, status, priority,
        assigned_to, created_by, due_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, organization_id, project_id, title, description, status, priority,
                assigned_to, created_by, due_date, version, created_at, updated_at
      `,
      [
        input.organizationId,
        input.projectId,
        input.title.trim(),
        input.description.trim(),
        input.status,
        input.priority,
        input.assignedTo,
        input.createdBy,
        input.dueDate,
      ]
    );

    const task = mapRow(res.rows[0]!);

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.createdBy,
        entityType: "task",
        entityId: task.id,
        action: "task.created",
        metadata: {
          projectId: task.projectId,
          title: task.title,
          version: task.version,
          assignedTo: task.assignedTo,
        },
      },
      client
    );

    if (task.assignedTo) {
      await enqueueNotificationJob(
        {
          organizationId: input.organizationId,
          recipientUserId: task.assignedTo,
          taskId: task.id,
          eventType: "task.assigned",
          idempotencyKey: `task-assigned:${task.id}:v${task.version}:${task.assignedTo}`,
          payload: {
            taskId: task.id,
            taskTitle: task.title,
            projectId: task.projectId,
            version: task.version,
            assignedBy: input.createdBy,
          },
        },
        client
      );
    }

    await client.query("COMMIT");
    return task;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateTaskWithOptimisticLock(input: {
  organizationId: string;
  taskId: string;
  expectedVersion: number;
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  hasAssignedTo: boolean;
  assignedTo: string | null;
  hasDueDate: boolean;
  dueDate: Date | null;
  actorUserId: string;
}): Promise<
  | { status: "updated"; task: TaskRecord }
  | { status: "not_found" }
  | { status: "version_conflict"; currentVersion: number }
> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existingRes = await client.query<{
      id: string;
      version: number;
      assigned_to: string | null;
    }>(
      `
      SELECT id, version, assigned_to
      FROM tasks
      WHERE id = $1 AND organization_id = $2
      FOR UPDATE
      `,
      [input.taskId, input.organizationId]
    );

    const existing = existingRes.rows[0];
    if (!existing) {
      await client.query("ROLLBACK");
      return { status: "not_found" };
    }

    if (existing.version !== input.expectedVersion) {
      await client.query("ROLLBACK");
      return { status: "version_conflict", currentVersion: existing.version };
    }

    const updateRes = await client.query<TaskRow>(
      `
      UPDATE tasks
      SET
        title = COALESCE($3, title),
        description = COALESCE($4, description),
        status = COALESCE($5, status),
        priority = COALESCE($6, priority),
        assigned_to = CASE WHEN $7::boolean THEN $8::uuid ELSE assigned_to END,
        due_date = CASE WHEN $9::boolean THEN $10::timestamptz ELSE due_date END,
        version = version + 1
      WHERE id = $1 AND organization_id = $2 AND version = $11
      RETURNING id, organization_id, project_id, title, description, status, priority,
                assigned_to, created_by, due_date, version, created_at, updated_at
      `,
      [
        input.taskId,
        input.organizationId,
        input.title !== undefined ? input.title.trim() : null,
        input.description !== undefined ? input.description.trim() : null,
        input.status ?? null,
        input.priority ?? null,
        input.hasAssignedTo,
        input.assignedTo,
        input.hasDueDate,
        input.dueDate,
        input.expectedVersion,
      ]
    );

    const row = updateRes.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return { status: "version_conflict", currentVersion: existing.version };
    }

    const updatedTask = mapRow(row);

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "task",
        entityId: updatedTask.id,
        action: "task.updated",
        metadata: {
          version: updatedTask.version,
          status: updatedTask.status,
          assignedTo: updatedTask.assignedTo,
        },
      },
      client
    );

    if (
      updatedTask.assignedTo &&
      updatedTask.assignedTo !== existing.assigned_to
    ) {
      await enqueueNotificationJob(
        {
          organizationId: input.organizationId,
          recipientUserId: updatedTask.assignedTo,
          taskId: updatedTask.id,
          eventType: "task.assigned",
          idempotencyKey: `task-assigned:${updatedTask.id}:v${updatedTask.version}:${updatedTask.assignedTo}`,
          payload: {
            taskId: updatedTask.id,
            taskTitle: updatedTask.title,
            projectId: updatedTask.projectId,
            version: updatedTask.version,
            assignedBy: input.actorUserId,
          },
        },
        client
      );
    }

    await client.query("COMMIT");
    return { status: "updated", task: updatedTask };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
