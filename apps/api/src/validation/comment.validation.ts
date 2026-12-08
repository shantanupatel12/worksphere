import { z } from "zod";

export const commentTaskParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
  taskId: z.string().uuid("taskId must be a valid UUID"),
});

export const commentIdParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
  taskId: z.string().uuid("taskId must be a valid UUID"),
  commentId: z.string().uuid("commentId must be a valid UUID"),
});

export const listCommentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const createCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment body is required")
    .max(4000, "Comment body must be at most 4000 characters"),
});

export const updateCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment body is required")
    .max(4000, "Comment body must be at most 4000 characters"),
});
