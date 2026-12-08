import * as commentRepo from "../repositories/comment.repository.js";
import * as taskRepo from "../repositories/task.repository.js";
import { forbidden, notFound } from "../utils/errors.js";

async function requireTaskInOrg(organizationId: string, taskId: string): Promise<void> {
  const task = await taskRepo.findTaskByIdInOrg(organizationId, taskId);
  if (!task) {
    throw notFound("TASK_NOT_FOUND", "Task not found in this organization");
  }
}

export async function listComments(input: {
  organizationId: string;
  taskId: string;
  limit: number;
  offset: number;
}) {
  await requireTaskInOrg(input.organizationId, input.taskId);
  return commentRepo.listCommentsByTaskInOrg(input);
}

export async function createComment(input: {
  organizationId: string;
  taskId: string;
  authorUserId: string;
  body: string;
}) {
  await requireTaskInOrg(input.organizationId, input.taskId);
  return commentRepo.createCommentInTask(input);
}

export async function updateComment(input: {
  organizationId: string;
  taskId: string;
  commentId: string;
  actorUserId: string;
  body: string;
}) {
  await requireTaskInOrg(input.organizationId, input.taskId);

  const existing = await commentRepo.findCommentByIdInTask({
    organizationId: input.organizationId,
    taskId: input.taskId,
    commentId: input.commentId,
  });
  if (!existing) {
    throw notFound("COMMENT_NOT_FOUND", "Comment not found on this task");
  }

  if (!existing.authorUserId || existing.authorUserId !== input.actorUserId) {
    throw forbidden(
      "COMMENT_AUTHOR_REQUIRED",
      "Only the comment author can edit this comment"
    );
  }

  const updated = await commentRepo.updateCommentInTask(input);
  if (!updated) {
    throw notFound("COMMENT_NOT_FOUND", "Comment not found on this task");
  }
  return updated;
}

export async function deleteComment(input: {
  organizationId: string;
  taskId: string;
  commentId: string;
  actorUserId: string;
}) {
  await requireTaskInOrg(input.organizationId, input.taskId);

  const existing = await commentRepo.findCommentByIdInTask({
    organizationId: input.organizationId,
    taskId: input.taskId,
    commentId: input.commentId,
  });
  if (!existing) {
    throw notFound("COMMENT_NOT_FOUND", "Comment not found on this task");
  }

  if (!existing.authorUserId || existing.authorUserId !== input.actorUserId) {
    throw forbidden(
      "COMMENT_AUTHOR_REQUIRED",
      "Only the comment author can delete this comment"
    );
  }

  const deleted = await commentRepo.deleteCommentInTask(input);
  if (!deleted) {
    throw notFound("COMMENT_NOT_FOUND", "Comment not found on this task");
  }
  return { message: "Comment deleted successfully" };
}
