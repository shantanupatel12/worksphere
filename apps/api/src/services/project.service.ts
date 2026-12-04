import * as projectRepo from "../repositories/project.repository.js";
import type { ProjectStatus } from "../repositories/project.repository.js";
import { notFound } from "../utils/errors.js";

export async function listProjects(input: {
  organizationId: string;
  status?: ProjectStatus;
  limit: number;
  offset: number;
}) {
  return projectRepo.listProjectsByOrg(input);
}

export async function getProject(organizationId: string, projectId: string) {
  const project = await projectRepo.findProjectByIdInOrg(organizationId, projectId);
  if (!project) {
    throw notFound("PROJECT_NOT_FOUND", "Project not found in this organization");
  }
  return project;
}

export async function createProject(input: {
  organizationId: string;
  name: string;
  description: string;
  createdBy: string;
}) {
  return projectRepo.createProjectInOrg(input);
}

export async function updateProject(input: {
  organizationId: string;
  projectId: string;
  name?: string;
  description?: string;
  status?: ProjectStatus;
  actorUserId: string;
}) {
  const updated = await projectRepo.updateProjectInOrg(input);
  if (!updated) {
    throw notFound("PROJECT_NOT_FOUND", "Project not found in this organization");
  }
  return updated;
}
