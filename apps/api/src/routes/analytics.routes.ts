import { Router } from "express";
import { getAnalyticsSummaryHandler } from "../controllers/analytics.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { ALL_ORG_ROLES, requireOrgMember } from "../middleware/tenant.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get(
  "/:orgId/analytics/summary",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(getAnalyticsSummaryHandler)
);
