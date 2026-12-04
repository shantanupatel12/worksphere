import type { NextFunction, Request, Response } from "express";
import { findOrganizationMembership } from "../repositories/organization.repository.js";
import type { OrgRole } from "../types/express.js";
import { forbidden, unauthorized } from "../utils/errors.js";
import { orgIdParamSchema } from "../validation/organization.validation.js";

export const ALL_ORG_ROLES: readonly OrgRole[] = [
  "owner",
  "project_manager",
  "member",
  "auditor",
];

export const AUDIT_READ_ROLES: readonly OrgRole[] = [
  "owner",
  "project_manager",
  "auditor",
];

export const ORG_ADMIN_ROLES: readonly OrgRole[] = ["owner"];

export function requirePlatformAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    next(unauthorized("UNAUTHORIZED", "Authentication required"));
    return;
  }

  if (req.user.platformRole !== "platform_admin") {
    next(forbidden("PLATFORM_ADMIN_REQUIRED", "Platform administrator privileges are required"));
    return;
  }

  next();
}

export function requireOrgMember(...allowedRoles: OrgRole[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw unauthorized("UNAUTHORIZED", "Authentication required");
      }

      const { orgId } = orgIdParamSchema.parse(req.params);

      // Always resolve organization membership and role from PostgreSQL, never from client input
      const membership = await findOrganizationMembership(orgId, req.user.id);
      if (!membership) {
        throw forbidden("ORG_ACCESS_DENIED", "You do not have access to this organization");
      }

      if (membership.organizationStatus !== "active") {
        throw forbidden("ORG_SUSPENDED", "This organization is currently suspended");
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(membership.role)) {
        throw forbidden(
          "INSUFFICIENT_ROLE",
          "Your organization role does not permit this action"
        );
      }

      req.tenant = {
        organizationId: membership.organizationId,
        organizationName: membership.organizationName,
        organizationSlug: membership.organizationSlug,
        organizationStatus: membership.organizationStatus,
        role: membership.role,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}
