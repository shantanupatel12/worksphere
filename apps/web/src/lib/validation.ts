import { z } from "zod";

export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(255),
  password: z.string().min(1, "Password is required").max(128),
});

export const registerFormSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(120),
  email: z.string().trim().email("Enter a valid email address").max(255),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

export const createOrgFormSchema = z.object({
  name: z.string().trim().min(1, "Organization name is required").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug must be at least 2 characters")
    .max(80)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Use lowercase letters, numbers, and single hyphens only"
    ),
});

export const addMemberFormSchema = z.object({
  email: z.string().trim().email("Enter a valid user email").max(255),
  role: z.enum(["owner", "project_manager", "member", "auditor"]),
});

export const createProjectFormSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(150),
  description: z.string().trim().max(4000).default(""),
});

export const createTaskFormSchema = z.object({
  projectId: z.string().uuid("Select a valid project"),
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().trim().max(4000).default(""),
  status: z.enum(["todo", "in_progress", "in_review", "done"]).default("todo"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  assignedTo: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
});

/** Converts a YYYY-MM-DD date input value to an end-of-day UTC ISO string, or null when cleared. */
export function toUtcDueDateIso(dateValue: string): string | null {
  const trimmed = dateValue.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error("Due date must use YYYY-MM-DD format");
  }
  const parsed = new Date(`${trimmed}T23:59:59.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid due date");
  }
  return parsed.toISOString();
}

/** Extracts YYYY-MM-DD for an HTML date input from an ISO timestamp string. */
export function toDateInputValue(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) {
    return "";
  }
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp.slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}
