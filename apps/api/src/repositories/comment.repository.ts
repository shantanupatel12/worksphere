import { pool } from "../db/pool.js";
import { recordActivityLog } from "./activityLog.repository.js";

export interface TaskCommentRecord {
  id: string;
  organizationId: string;
  taskId: string;
  authorUserId: string | null;
  authorFullName: string | null;
  authorEmail: string | null;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

interface TaskCommentRow {
  id: string;
  organization_id: string;
  task_id: string;
  author_user_id: string | null;
  author_full_name: string | null;
  author_email: string | null;
  body: string;
  created_at: Date;
  updated_at: Date;
}

function mapRow(row: TaskCommentRow): TaskCommentRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    taskId: row.task_id,
    authorUserId: row.author_user_id,
    authorFullName: row.author_full_name,
    authorEmail: row.author_email,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listCommentsByTaskInOrg(input: {
  organizationId: string;
  taskId: string;
  limit: number;
  offset: number;
}): Promise<TaskCommentRecord[]> {
  const res = await pool.query<TaskCommentRow>(
    `
    SELECT c.id, c.organization_id, c.task_id, c.author_user_id,
           u.full_name AS author_full_name, u.email AS author_email,
           c.body, c.created_at, c.updated_at
    FROM task_comments c
    LEFT JOIN users u ON u.id = c.author_user_id
    WHERE c.organization_id = $1 AND c.task_id = $2
    ORDER BY c.created_at ASC
    LIMIT $3 OFFSET $4
    `,
    [input.organizationId, input.taskId, input.limit, input.offset]
  );

  return res.rows.map(mapRow);
}

export async function findCommentByIdInTask(input: {
  organizationId: string;
  taskId: string;
  commentId: string;
}): Promise<TaskCommentRecord | null> {
  const res = await pool.query<TaskCommentRow>(
    `
    SELECT c.id, c.organization_id, c.task_id, c.author_user_id,
           u.full_name AS author_full_name, u.email AS author_email,
           c.body, c.created_at, c.updated_at
    FROM task_comments c
    LEFT JOIN users u ON u.id = c.author_user_id
    WHERE c.id = $1 AND c.organization_id = $2 AND c.task_id = $3
    LIMIT 1
    `,
    [input.commentId, input.organizationId, input.taskId]
  );

  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function createCommentInTask(input: {
  organizationId: string;
  taskId: string;
  authorUserId: string;
  body: string;
}): Promise<TaskCommentRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query<{ id: string }>(
      `
      INSERT INTO task_comments (organization_id, task_id, author_user_id, body)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [input.organizationId, input.taskId, input.authorUserId, input.body.trim()]
    );

    const commentId = inserted.rows[0]!.id;

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.authorUserId,
        entityType: "comment",
        entityId: commentId,
        action: "comment.created",
        metadata: { taskId: input.taskId },
      },
      client
    );

    const fullRes = await client.query<TaskCommentRow>(
      `
      SELECT c.id, c.organization_id, c.task_id, c.author_user_id,
             u.full_name AS author_full_name, u.email AS author_email,
             c.body, c.created_at, c.updated_at
      FROM task_comments c
      LEFT JOIN users u ON u.id = c.author_user_id
      WHERE c.id = $1
      LIMIT 1
      `,
      [commentId]
    );

    await client.query("COMMIT");
    return mapRow(fullRes.rows[0]!);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateCommentInTask(input: {
  organizationId: string;
  taskId: string;
  commentId: string;
  actorUserId: string;
  body: string;
}): Promise<TaskCommentRecord | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const updated = await client.query<{ id: string }>(
      `
      UPDATE task_comments
      SET body = $4
      WHERE id = $1 AND organization_id = $2 AND task_id = $3
      RETURNING id
      `,
      [input.commentId, input.organizationId, input.taskId, input.body.trim()]
    );

    if (!updated.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "comment",
        entityId: input.commentId,
        action: "comment.updated",
        metadata: { taskId: input.taskId },
      },
      client
    );

    const fullRes = await client.query<TaskCommentRow>(
      `
      SELECT c.id, c.organization_id, c.task_id, c.author_user_id,
             u.full_name AS author_full_name, u.email AS author_email,
             c.body, c.created_at, c.updated_at
      FROM task_comments c
      LEFT JOIN users u ON u.id = c.author_user_id
      WHERE c.id = $1
      LIMIT 1
      `,
      [input.commentId]
    );

    await client.query("COMMIT");
    return mapRow(fullRes.rows[0]!);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteCommentInTask(input: {
  organizationId: string;
  taskId: string;
  commentId: string;
  actorUserId: string;
}): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const deleted = await client.query<{ id: string }>(
      `
      DELETE FROM task_comments
      WHERE id = $1 AND organization_id = $2 AND task_id = $3
      RETURNING id
      `,
      [input.commentId, input.organizationId, input.taskId]
    );

    if (!deleted.rows[0]) {
      await client.query("ROLLBACK");
      return false;
    }

    await recordActivityLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        entityType: "comment",
        entityId: input.commentId,
        action: "comment.deleted",
        metadata: { taskId: input.taskId },
      },
      client
    );

    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
