import type { Request, Response } from "express";
import * as taskService from "../services/task.service.js";
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  updateTaskSchema,
} from "../validation/task.validation.js";

export async function listTasksHandler(req: Request, res: Response): Promise<void> {
  const query = listTasksQuerySchema.parse(req.query);
  const tasks = await taskService.listTasks({
    organizationId: req.tenant!.organizationId,
    projectId: query.projectId,
    status: query.status,
    priority: query.priority,
    assignedTo: query.assignedTo,
    limit: query.limit,
    offset: query.offset,
  });
  res.status(200).json({
    tasks,
    pagination: { limit: query.limit, offset: query.offset },
  });
}

export async function getTaskHandler(req: Request, res: Response): Promise<void> {
  const { taskId } = taskIdParamSchema.parse(req.params);
  const task = await taskService.getTask(req.tenant!.organizationId, taskId);
  res.status(200).json({ task });
}

export async function createTaskHandler(req: Request, res: Response): Promise<void> {
  const input = createTaskSchema.parse(req.body);
  const task = await taskService.createTask({
    organizationId: req.tenant!.organizationId,
    projectId: input.projectId,
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assignedTo: input.assignedTo,
    createdBy: req.user!.id,
    dueDate: input.dueDate,
  });
  res.status(201).json({ task });
}

export async function updateTaskHandler(req: Request, res: Response): Promise<void> {
  const { taskId } = taskIdParamSchema.parse(req.params);
  const input = updateTaskSchema.parse(req.body);
  const task = await taskService.updateTask({
    organizationId: req.tenant!.organizationId,
    taskId,
    actorUserId: req.user!.id,
    actorRole: req.tenant!.role,
    version: input.version,
    title: input.title,
    description: input.description,
    status: input.status,
    priority: input.priority,
    assignedTo: input.assignedTo,
    dueDate: input.dueDate,
  });
  res.status(200).json({ task });
}
