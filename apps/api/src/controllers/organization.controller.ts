import type { Request, Response } from "express";
import * as orgService from "../services/organization.service.js";
import { unauthorized } from "../utils/errors.js";
import {
  addMemberSchema,
  createOrganizationSchema,
  memberIdParamSchema,
  paginationQuerySchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from "../validation/organization.validation.js";

export async function listMyOrganizationsHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw unauthorized("UNAUTHORIZED", "Authentication required");
  }
  const organizations = await orgService.listMyOrganizations(req.user.id);
  res.status(200).json({ organizations });
}

export async function createOrganizationHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw unauthorized("UNAUTHORIZED", "Authentication required");
  }
  const input = createOrganizationSchema.parse(req.body);
  const organization = await orgService.createOrganization({
    name: input.name,
    slug: input.slug,
    ownerUserId: req.user.id,
  });
  res.status(201).json({ organization });
}

export async function getOrganizationHandler(req: Request, res: Response): Promise<void> {
  const organization = await orgService.getOrganization(req.tenant!.organizationId);
  res.status(200).json({
    organization,
    membership: { role: req.tenant!.role },
  });
}

export async function updateOrganizationHandler(req: Request, res: Response): Promise<void> {
  const input = updateOrganizationSchema.parse(req.body);
  const organization = await orgService.updateOrganization({
    organizationId: req.tenant!.organizationId,
    name: input.name,
    actorUserId: req.user!.id,
  });
  res.status(200).json({ organization });
}

export async function listMembersHandler(req: Request, res: Response): Promise<void> {
  const members = await orgService.listMembers(req.tenant!.organizationId);
  res.status(200).json({ members });
}

export async function addMemberHandler(req: Request, res: Response): Promise<void> {
  const input = addMemberSchema.parse(req.body);
  const member = await orgService.addMember({
    organizationId: req.tenant!.organizationId,
    email: input.email,
    role: input.role,
    actorUserId: req.user!.id,
  });
  res.status(201).json({ member });
}

export async function updateMemberRoleHandler(req: Request, res: Response): Promise<void> {
  const { memberId } = memberIdParamSchema.parse(req.params);
  const input = updateMemberRoleSchema.parse(req.body);
  const member = await orgService.updateMemberRole({
    organizationId: req.tenant!.organizationId,
    memberId,
    role: input.role,
    actorUserId: req.user!.id,
  });
  res.status(200).json({ member });
}

export async function removeMemberHandler(req: Request, res: Response): Promise<void> {
  const { memberId } = memberIdParamSchema.parse(req.params);
  const result = await orgService.removeMember({
    organizationId: req.tenant!.organizationId,
    memberId,
    actorUserId: req.user!.id,
  });
  res.status(200).json(result);
}

export async function listActivityLogsHandler(req: Request, res: Response): Promise<void> {
  const { limit, offset } = paginationQuerySchema.parse(req.query);
  const logs = await orgService.listActivityLogs({
    organizationId: req.tenant!.organizationId,
    limit,
    offset,
  });
  res.status(200).json({ activityLogs: logs, pagination: { limit, offset } });
}
