import { z } from "zod";

export const projectStatusSchema = z.enum(["active", "completed", "archived"]);

export const projectIdParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
  projectId: z.string().uuid("projectId must be a valid UUID"),
});

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Project name is required")
    .max(150, "Project name must be at most 150 characters"),
  description: z.string().trim().max(4000).default(""),
});

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Project name is required")
      .max(150, "Project name must be at most 150 characters")
      .optional(),
    description: z.string().trim().max(4000).optional(),
    status: projectStatusSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.status !== undefined,
    { message: "At least one project field must be provided for update" }
  );

export const listProjectsQuerySchema = z.object({
  status: projectStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
