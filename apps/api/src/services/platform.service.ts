import * as orgRepo from "../repositories/organization.repository.js";
import type { OrgStatus } from "../types/express.js";
import { notFound } from "../utils/errors.js";

export async function listAllOrganizations(limit: number, offset: number) {
  return orgRepo.listAllOrganizationsForPlatform(limit, offset);
}

export async function updateOrganizationStatus(input: {
  organizationId: string;
  status: OrgStatus;
  actorUserId: string;
}) {
  const updated = await orgRepo.updateOrganizationStatusForPlatform(input);
  if (!updated) {
    throw notFound("ORG_NOT_FOUND", "Organization not found");
  }
  return updated;
}
