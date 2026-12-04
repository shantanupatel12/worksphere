import { findOrganizationMembership } from "../repositories/organization.repository.js";
import * as projectRepo from "../repositories/project.repository.js";
import * as taskRepo from "../repositories/task.repository.js";
import type { TaskPriority, TaskStatus } from "../repositories/task.repository.js";
import type { OrgRole } from "../types/express.js";
import { AppError, badRequest, forbidden, notFound } from "../utils/errors.js";

export async function listTasks(input: {
  organizationId: string;
  projectId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string;
  limit: number;
  offset: number;
}) {
  return taskRepo.listTasksByOrg(input);
}

export async function getTask(organizationId: string, taskId: string) {
  const task = await taskRepo.findTaskByIdInOrg(organizationId, taskId);
  if (!task) {
    throw notFound("TASK_NOT_FOUND", "Task not found in this organization");
  }
  return task;
}

export async function createTask(input: {
  organizationId: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo?: string | null;
  createdBy: string;
  dueDate?: string | null;
}) {
  const project = await projectRepo.findProjectByIdInOrg(
    input.organizationId,
    input.projectId
  );
  if (!project) {
    throw notFound("PROJECT_NOT_FOUND", "Project not found in this organization");
  }

  const assignedTo = input.assignedTo ?? null;
  if (assignedTo !== null) {
    const assigneeMembership = await findOrganizationMembership(
      input.organizationId,
      assignedTo
    );
    if (!assigneeMembership) {
      throw badRequest(
        "INVALID_ASSIGNEE",
        "Assigned user must be a member of this organization"
      );
    }
  }

  return taskRepo.createTaskInOrg({
    organizationId: input.organizationId,
    projectId: input.projectId,
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assignedTo,
    createdBy: input.createdBy,
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
  });
}

export async function updateTask(input: {
  organizationId: string;
  taskId: string;
  actorUserId: string;
  actorRole: OrgRole;
  version: number;
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string | null;
  dueDate?: string | null;
}) {
  if (input.actorRole === "member" && input.assignedTo !== undefined) {
    throw forbidden(
      "INSUFFICIENT_ROLE",
      "Members cannot assign or reassign tasks"
    );
  }

  const hasAssignedTo = input.assignedTo !== undefined;
  const assignedTo = input.assignedTo ?? null;

  if (hasAssignedTo && assignedTo !== null) {
    const assigneeMembership = await findOrganizationMembership(
      input.organizationId,
      assignedTo
    );
    if (!assigneeMembership) {
      throw badRequest(
        "INVALID_ASSIGNEE",
        "Assigned user must be a member of this organization"
      );
    }
  }

  const hasDueDate = input.dueDate !== undefined;
  const dueDate = input.dueDate ? new Date(input.dueDate) : null;

  const result = await taskRepo.updateTaskWithOptimisticLock({
    organizationId: input.organizationId,
    taskId: input.taskId,
    expectedVersion: input.version,
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    hasAssignedTo,
    assignedTo,
    hasDueDate,
    dueDate,
    actorUserId: input.actorUserId,
  });

  if (result.status === "not_found") {
    throw notFound("TASK_NOT_FOUND", "Task not found in this organization");
  }

  if (result.status === "version_conflict") {
    throw new AppError(
      409,
      "VERSION_CONFLICT",
      "Task was modified by another request; reload and retry with the latest version",
      { currentVersion: result.currentVersion }
    );
  }

  return result.task;
}
