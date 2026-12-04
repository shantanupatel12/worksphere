import { Router } from "express";
import {
  listAllOrganizationsHandler,
  updateOrganizationStatusHandler,
} from "../controllers/platform.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requirePlatformAdmin } from "../middleware/tenant.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const platformRouter = Router();

platformRouter.use(requireAuth, requirePlatformAdmin);

platformRouter.get("/organizations", asyncHandler(listAllOrganizationsHandler));
platformRouter.patch(
  "/organizations/:orgId/status",
  asyncHandler(updateOrganizationStatusHandler)
);
