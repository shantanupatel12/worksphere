import type { OrgRole } from "@/types/api";

export function canManageOrgAndMembers(role: OrgRole | null | undefined): boolean {
  return role === "owner";
}

export function canManageProjects(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function canCreateOrAssignTasks(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function canEditTaskFields(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager" || role === "member";
}

export function canViewActivityLogs(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager" || role === "auditor";
}

export function canProcessNotificationJobs(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function isReadOnlyRole(role: OrgRole | null | undefined): boolean {
  return role === "auditor";
}
