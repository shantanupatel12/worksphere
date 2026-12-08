import type { Request, Response } from "express";
import * as commentService from "../services/comment.service.js";
import {
  commentIdParamSchema,
  commentTaskParamSchema,
  createCommentSchema,
  listCommentsQuerySchema,
  updateCommentSchema,
} from "../validation/comment.validation.js";

export async function listCommentsHandler(req: Request, res: Response): Promise<void> {
  const { taskId } = commentTaskParamSchema.parse(req.params);
  const query = listCommentsQuerySchema.parse(req.query);
  const comments = await commentService.listComments({
    organizationId: req.tenant!.organizationId,
    taskId,
    limit: query.limit,
    offset: query.offset,
  });
  res.status(200).json({
    comments,
    pagination: { limit: query.limit, offset: query.offset },
  });
}

export async function createCommentHandler(req: Request, res: Response): Promise<void> {
  const { taskId } = commentTaskParamSchema.parse(req.params);
  const input = createCommentSchema.parse(req.body);
  const comment = await commentService.createComment({
    organizationId: req.tenant!.organizationId,
    taskId,
    authorUserId: req.user!.id,
    body: input.body,
  });
  res.status(201).json({ comment });
}

export async function updateCommentHandler(req: Request, res: Response): Promise<void> {
  const { taskId, commentId } = commentIdParamSchema.parse(req.params);
  const input = updateCommentSchema.parse(req.body);
  const comment = await commentService.updateComment({
    organizationId: req.tenant!.organizationId,
    taskId,
    commentId,
    actorUserId: req.user!.id,
    body: input.body,
  });
  res.status(200).json({ comment });
}

export async function deleteCommentHandler(req: Request, res: Response): Promise<void> {
  const { taskId, commentId } = commentIdParamSchema.parse(req.params);
  const result = await commentService.deleteComment({
    organizationId: req.tenant!.organizationId,
    taskId,
    commentId,
    actorUserId: req.user!.id,
  });
  res.status(200).json(result);
}
