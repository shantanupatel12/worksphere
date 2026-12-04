import { Router } from "express";
import {
  addMemberHandler,
  createOrganizationHandler,
  getOrganizationHandler,
  listActivityLogsHandler,
  listMembersHandler,
  listMyOrganizationsHandler,
  removeMemberHandler,
  updateMemberRoleHandler,
  updateOrganizationHandler,
} from "../controllers/organization.controller.js";
import { requireAuth } from "../middleware/auth.js";
import {
  ALL_ORG_ROLES,
  AUDIT_READ_ROLES,
  ORG_ADMIN_ROLES,
  requireOrgMember,
} from "../middleware/tenant.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const organizationRouter = Router();

organizationRouter.use(requireAuth);

organizationRouter.get("/", asyncHandler(listMyOrganizationsHandler));
organizationRouter.post("/", asyncHandler(createOrganizationHandler));

organizationRouter.get(
  "/:orgId",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(getOrganizationHandler)
);
organizationRouter.patch(
  "/:orgId",
  requireOrgMember(...ORG_ADMIN_ROLES),
  asyncHandler(updateOrganizationHandler)
);

organizationRouter.get(
  "/:orgId/members",
  requireOrgMember(...ALL_ORG_ROLES),
  asyncHandler(listMembersHandler)
);
organizationRouter.post(
  "/:orgId/members",
  requireOrgMember(...ORG_ADMIN_ROLES),
  asyncHandler(addMemberHandler)
);
organizationRouter.patch(
  "/:orgId/members/:memberId",
  requireOrgMember(...ORG_ADMIN_ROLES),
  asyncHandler(updateMemberRoleHandler)
);
organizationRouter.delete(
  "/:orgId/members/:memberId",
  requireOrgMember(...ORG_ADMIN_ROLES),
  asyncHandler(removeMemberHandler)
);

organizationRouter.get(
  "/:orgId/activity",
  requireOrgMember(...AUDIT_READ_ROLES),
  asyncHandler(listActivityLogsHandler)
);
