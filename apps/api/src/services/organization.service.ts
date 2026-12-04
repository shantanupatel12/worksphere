import * as activityLogRepo from "../repositories/activityLog.repository.js";
import * as orgRepo from "../repositories/organization.repository.js";
import * as userRepo from "../repositories/user.repository.js";
import type { OrgRole } from "../types/express.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";

export async function listMyOrganizations(userId: string) {
  return orgRepo.listOrganizationsForUser(userId);
}

export async function createOrganization(input: {
  name: string;
  slug: string;
  ownerUserId: string;
}) {
  try {
    return await orgRepo.createOrganizationWithOwner(input);
  } catch (err) {
    const pgCode = (err as { code?: string }).code;
    if (pgCode === "23505") {
      throw conflict("ORG_SLUG_EXISTS", "An organization with this slug already exists");
    }
    throw err;
  }
}

export async function getOrganization(organizationId: string) {
  const org = await orgRepo.findOrganizationById(organizationId);
  if (!org) {
    throw notFound("ORG_NOT_FOUND", "Organization not found");
  }
  return org;
}

export async function updateOrganization(input: {
  organizationId: string;
  name: string;
  actorUserId: string;
}) {
  const updated = await orgRepo.updateOrganizationName(input);
  if (!updated) {
    throw notFound("ORG_NOT_FOUND", "Organization not found");
  }
  return updated;
}

export async function listMembers(organizationId: string) {
  return orgRepo.listMembersByOrg(organizationId);
}

export async function addMember(input: {
  organizationId: string;
  email: string;
  role: OrgRole;
  actorUserId: string;
}) {
  const user = await userRepo.findUserByEmail(input.email);
  if (!user || !user.isActive) {
    throw notFound("USER_NOT_FOUND", "Target user account was not found");
  }

  try {
    return await orgRepo.addMemberToOrg({
      organizationId: input.organizationId,
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: input.role,
      actorUserId: input.actorUserId,
    });
  } catch (err) {
    const pgCode = (err as { code?: string }).code;
    if (pgCode === "23505") {
      throw conflict("MEMBERSHIP_EXISTS", "User is already a member of this organization");
    }
    throw err;
  }
}

export async function updateMemberRole(input: {
  organizationId: string;
  memberId: string;
  role: OrgRole;
  actorUserId: string;
}) {
  const result = await orgRepo.updateMemberRoleInOrg(input);
  if (result.status === "not_found") {
    throw notFound("MEMBER_NOT_FOUND", "Membership not found in this organization");
  }
  if (result.status === "last_owner") {
    throw badRequest(
      "LAST_OWNER_REQUIRED",
      "Organization must retain at least one owner"
    );
  }
  return result.member;
}

export async function removeMember(input: {
  organizationId: string;
  memberId: string;
  actorUserId: string;
}) {
  const result = await orgRepo.deleteMemberInOrg(input);
  if (result.status === "not_found") {
    throw notFound("MEMBER_NOT_FOUND", "Membership not found in this organization");
  }
  if (result.status === "last_owner") {
    throw badRequest(
      "LAST_OWNER_REQUIRED",
      "Organization must retain at least one owner"
    );
  }
  return { message: "Member removed successfully" };
}

export async function listActivityLogs(input: {
  organizationId: string;
  limit: number;
  offset: number;
}) {
  return activityLogRepo.listActivityLogsByOrg(
    input.organizationId,
    input.limit,
    input.offset
  );
}
