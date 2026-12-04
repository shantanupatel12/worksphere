import type { Request, Response } from "express";
import * as projectService from "../services/project.service.js";
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  updateProjectSchema,
} from "../validation/project.validation.js";

export async function listProjectsHandler(req: Request, res: Response): Promise<void> {
  const query = listProjectsQuerySchema.parse(req.query);
  const projects = await projectService.listProjects({
    organizationId: req.tenant!.organizationId,
    status: query.status,
    limit: query.limit,
    offset: query.offset,
  });
  res.status(200).json({
    projects,
    pagination: { limit: query.limit, offset: query.offset },
  });
}

export async function getProjectHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = projectIdParamSchema.parse(req.params);
  const project = await projectService.getProject(req.tenant!.organizationId, projectId);
  res.status(200).json({ project });
}

export async function createProjectHandler(req: Request, res: Response): Promise<void> {
  const input = createProjectSchema.parse(req.body);
  const project = await projectService.createProject({
    organizationId: req.tenant!.organizationId,
    name: input.name,
    description: input.description,
    createdBy: req.user!.id,
  });
  res.status(201).json({ project });
}

export async function updateProjectHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = projectIdParamSchema.parse(req.params);
  const input = updateProjectSchema.parse(req.body);
  const project = await projectService.updateProject({
    organizationId: req.tenant!.organizationId,
    projectId,
    name: input.name,
    description: input.description,
    status: input.status,
    actorUserId: req.user!.id,
  });
  res.status(200).json({ project });
}
