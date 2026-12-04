import type { Request, Response } from "express";
import * as platformService from "../services/platform.service.js";
import {
  orgIdParamSchema,
  paginationQuerySchema,
  updateOrganizationStatusSchema,
} from "../validation/organization.validation.js";

export async function listAllOrganizationsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { limit, offset } = paginationQuerySchema.parse(req.query);
  const organizations = await platformService.listAllOrganizations(limit, offset);
  res.status(200).json({ organizations, pagination: { limit, offset } });
}

export async function updateOrganizationStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { orgId } = orgIdParamSchema.parse(req.params);
  const input = updateOrganizationStatusSchema.parse(req.body);
  const organization = await platformService.updateOrganizationStatus({
    organizationId: orgId,
    status: input.status,
    actorUserId: req.user!.id,
  });
  res.status(200).json({ organization });
}
