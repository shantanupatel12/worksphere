export type PlatformRole = "user" | "platform_admin";
export type OrgRole = "owner" | "project_manager" | "member" | "auditor";
export type OrgStatus = "active" | "suspended";
export type ProjectStatus = "active" | "completed" | "archived";
export type TaskStatus = "todo" | "in_progress" | "in_review" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface User {
  id: string;
  email: string;
  fullName: string;
  platformRole: PlatformRole;
  isActive: boolean;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: OrgStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UserOrganizationSummary extends Organization {
  role: OrgRole;
}

export interface PlatformOrganizationSummary extends Organization {
  memberCount: number;
}

export interface Member {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  fullName: string;
  role: OrgRole;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: string | null;
  createdBy: string;
  dueDate: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskComment {
  id: string;
  organizationId: string;
  taskId: string;
  authorUserId: string | null;
  authorFullName: string | null;
  authorEmail: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  organizationId: string;
  actorUserId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  organizationId: string;
  recipientUserId: string;
  taskId: string | null;
  notificationJobId: string;
  eventType: string;
  idempotencyKey: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface WorkerProcessResult {
  claimed: number;
  completed: number;
  failed: number;
  notificationsCreated: number;
}

export type AnalyticsHealthStatus = "healthy" | "at_risk" | "critical";

export interface AssigneeWorkloadItem {
  assignee: string;
  assigneeName: string | null;
  assigneeEmail: string | null;
  total: number;
  open: number;
  done: number;
  overdue: number;
}

export interface AnalyticsSummary {
  organizationId: string;
  organizationName: string;
  totalTasks: number;
  completedTasks: number;
  byStatus: Record<TaskStatus, number>;
  byPriority: Record<TaskPriority, number>;
  overdueCount: number;
  completionRate: number;
  avgCycleTimeHours: number | null;
  healthStatus: AnalyticsHealthStatus;
  workloadByAssignee: AssigneeWorkloadItem[];
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}
