import { z } from "zod";

export const orgRoleSchema = z.enum(["owner", "project_manager", "member", "auditor"]);
export const orgStatusSchema = z.enum(["active", "suspended"]);

export const orgIdParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
});

export const memberIdParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
  memberId: z.string().uuid("memberId must be a valid UUID"),
});

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Organization name is required")
    .max(120, "Organization name must be at most 120 characters"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug must be at least 2 characters")
    .max(80, "Slug must be at most 80 characters")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug must contain only lowercase letters, numbers, and single hyphens"
    ),
});

export const updateOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Organization name is required")
    .max(120, "Organization name must be at most 120 characters"),
});

export const addMemberSchema = z.object({
  email: z.string().trim().email("Must be a valid user email").max(255),
  role: orgRoleSchema,
});

export const updateMemberRoleSchema = z.object({
  role: orgRoleSchema,
});

export const updateOrganizationStatusSchema = z.object({
  status: orgStatusSchema,
});

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
