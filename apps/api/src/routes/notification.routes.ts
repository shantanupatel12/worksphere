import { Router } from "express";
import {
  listNotificationsHandler,
  processNotificationJobsHandler,
} from "../controllers/notification.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { ALL_ORG_ROLES, requireOrgMember } from "../middleware/tenant.js";
import type { OrgRole } from "../types/express.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const WORKER_TRIGGER_ROLES: OrgRole[] = ["owner", "project_manager"];

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

notificationRouter.get(
  "/:orgId/notifications",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(listNotificationsHandler)
);
notificationRouter.post(
  "/:orgId/notification-jobs/process",
  requireOrgMember(...WORKER_TRIGGER_ROLES),
  asyncHandler(processNotificationJobsHandler)
);
