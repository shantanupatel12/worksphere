import { z } from "zod";

export const taskStatusSchema = z.enum(["todo", "in_progress", "in_review", "done"]);
export const taskPrioritySchema = z.enum(["low", "medium", "high", "urgent"]);

export const taskIdParamSchema = z.object({
  orgId: z.string().uuid("orgId must be a valid UUID"),
  taskId: z.string().uuid("taskId must be a valid UUID"),
});

export const createTaskSchema = z.object({
  projectId: z.string().uuid("projectId must be a valid UUID"),
  title: z
    .string()
    .trim()
    .min(1, "Task title is required")
    .max(200, "Task title must be at most 200 characters"),
  description: z.string().trim().max(4000).default(""),
  status: taskStatusSchema.default("todo"),
  priority: taskPrioritySchema.default("medium"),
  assignedTo: z.string().uuid("assignedTo must be a valid UUID").nullable().optional(),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
});

export const updateTaskSchema = z
  .object({
    version: z
      .number()
      .int("version must be an integer")
      .min(1, "version must be at least 1"),
    title: z
      .string()
      .trim()
      .min(1, "Task title is required")
      .max(200, "Task title must be at most 200 characters")
      .optional(),
    description: z.string().trim().max(4000).optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    assignedTo: z.string().uuid("assignedTo must be a valid UUID").nullable().optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.status !== undefined ||
      data.priority !== undefined ||
      data.assignedTo !== undefined ||
      data.dueDate !== undefined,
    { message: "At least one task field besides version must be provided for update" }
  );

export const listTasksQuerySchema = z.object({
  projectId: z.string().uuid("projectId must be a valid UUID").optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  assignedTo: z.string().uuid("assignedTo must be a valid UUID").optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const processJobsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
