import { Router } from "express";
import {
  createCommentHandler,
  deleteCommentHandler,
  listCommentsHandler,
  updateCommentHandler,
} from "../controllers/comment.controller.js";
import {
  createTaskHandler,
  getTaskHandler,
  listTasksHandler,
  updateTaskHandler,
} from "../controllers/task.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { ALL_ORG_ROLES, requireOrgMember } from "../middleware/tenant.js";
import type { OrgRole } from "../types/express.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const TASK_CREATE_ROLES: OrgRole[] = ["owner", "project_manager"];
const TASK_UPDATE_ROLES: OrgRole[] = ["owner", "project_manager", "member"];

export const taskRouter = Router();

taskRouter.use(requireAuth);

taskRouter.get(
  "/:orgId/tasks",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(listTasksHandler)
);
taskRouter.post(
  "/:orgId/tasks",
  requireOrgMember(...TASK_CREATE_ROLES),
  asyncHandler(createTaskHandler)
);
taskRouter.get(
  "/:orgId/tasks/:taskId",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(getTaskHandler)
);
taskRouter.patch(
  "/:orgId/tasks/:taskId",
  requireOrgMember(...TASK_UPDATE_ROLES),
  asyncHandler(updateTaskHandler)
);
taskRouter.get(
  "/:orgId/tasks/:taskId/comments",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(listCommentsHandler)
);
taskRouter.post(
  "/:orgId/tasks/:taskId/comments",
  requireOrgMember(...TASK_UPDATE_ROLES),
  asyncHandler(createCommentHandler)
);
taskRouter.patch(
  "/:orgId/tasks/:taskId/comments/:commentId",
  requireOrgMember(...TASK_UPDATE_ROLES),
  asyncHandler(updateCommentHandler)
);
taskRouter.delete(
  "/:orgId/tasks/:taskId/comments/:commentId",
  requireOrgMember(...TASK_UPDATE_ROLES),
  asyncHandler(deleteCommentHandler)
);
