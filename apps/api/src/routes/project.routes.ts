import { Router } from "express";
import {
  createProjectHandler,
  getProjectHandler,
  listProjectsHandler,
  updateProjectHandler,
} from "../controllers/project.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { ALL_ORG_ROLES, requireOrgMember } from "../middleware/tenant.js";
import type { OrgRole } from "../types/express.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const PROJECT_MANAGE_ROLES: OrgRole[] = ["owner", "project_manager"];

export const projectRouter = Router();

projectRouter.use(requireAuth);

projectRouter.get(
  "/:orgId/projects",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(listProjectsHandler)
);
projectRouter.post(
  "/:orgId/projects",
  requireOrgMember(...PROJECT_MANAGE_ROLES),
  asyncHandler(createProjectHandler)
);
projectRouter.get(
  "/:orgId/projects/:projectId",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(getProjectHandler)
);
projectRouter.patch(
  "/:orgId/projects/:projectId",
  requireOrgMember(...PROJECT_MANAGE_ROLES),
  asyncHandler(updateProjectHandler)
);
