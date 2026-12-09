import type {
  ActivityLog,
  AnalyticsSummary,
  ApiErrorPayload,
  AuthResponse,
  Member,
  NotificationItem,
  OrgRole,
  OrgStatus,
  Organization,
  PlatformOrganizationSummary,
  Project,
  ProjectStatus,
  RefreshResponse,
  Task,
  TaskComment,
  TaskPriority,
  TaskStatus,
  User,
  UserOrganizationSummary,
  WorkerProcessResult,
} from "@/types/api";
import {
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "./session";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

export function extractVersionConflict(
  err: unknown
): { isConflict: true; currentVersion: number | null; message: string } | { isConflict: false } {
  if (err instanceof ApiError && err.status === 409 && err.code === "VERSION_CONFLICT") {
    const details = err.details as { currentVersion?: unknown } | undefined;
    const currentVersion =
      typeof details?.currentVersion === "number" ? details.currentVersion : null;
    return {
      isConflict: true,
      currentVersion,
      message: err.message,
    };
  }
  return { isConflict: false };
}

export function formatApiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.code === "LAST_OWNER_REQUIRED") {
      return "An organization must keep at least one owner.";
    }
    return err.message;
  }
  return fallback;
}

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : "http://localhost:4000";
  return base.replace(/\/+$/, "");
}

let refreshInFlight: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as Partial<ApiErrorPayload>;
    if (body.error && typeof body.error.message === "string") {
      return new ApiError(
        res.status,
        body.error.code ?? "API_ERROR",
        body.error.message,
        body.error.requestId,
        body.error.details
      );
    }
  } catch {
    // Non-JSON response fallback
  }
  return new ApiError(res.status, "API_ERROR", `Request failed with status ${res.status}`);
}

async function performTokenRefresh(): Promise<string | null> {
  const tokens = getStoredTokens();
  if (!tokens?.refreshToken) {
    return null;
  }

  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: tokens.refreshToken }),
  });

  if (!res.ok) {
    clearStoredTokens();
    sessionExpiredHandler?.();
    return null;
  }

  const data = (await res.json()) as RefreshResponse;
  setStoredTokens({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  });
  return data.accessToken;
}

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = performTokenRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    auth?: boolean;
  } = {}
): Promise<T> {
  const auth = options.auth ?? true;
  const method = options.method ?? "GET";

  const makeFetch = (accessToken?: string) => {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (auth && accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    return fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  const tokens = getStoredTokens();
  let res = await makeFetch(tokens?.accessToken);

  if (res.status === 401 && auth && tokens?.refreshToken) {
    const nextAccessToken = await refreshAccessTokenSingleFlight();
    if (nextAccessToken) {
      res = await makeFetch(nextAccessToken);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as T;
}

export const authApi = {
  register(input: { email: string; fullName: string; password: string }) {
    return apiRequest<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: input,
      auth: false,
    });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: input,
      auth: false,
    });
  },
  logout(refreshToken: string) {
    return apiRequest<{ message: string }>("/api/v1/auth/logout", {
      method: "POST",
      body: { refreshToken },
      auth: false,
    });
  },
  me() {
    return apiRequest<{ user: User }>("/api/v1/auth/me");
  },
};

export const organizationsApi = {
  listMine() {
    return apiRequest<{ organizations: UserOrganizationSummary[] }>("/api/v1/organizations");
  },
  create(input: { name: string; slug: string }) {
    return apiRequest<{ organization: UserOrganizationSummary }>("/api/v1/organizations", {
      method: "POST",
      body: input,
    });
  },
  getDetails(orgId: string) {
    return apiRequest<{ organization: Organization; membership: { role: OrgRole } }>(
      `/api/v1/organizations/${orgId}`
    );
  },
  listMembers(orgId: string) {
    return apiRequest<{ members: Member[] }>(`/api/v1/organizations/${orgId}/members`);
  },
  addMember(orgId: string, input: { email: string; role: OrgRole }) {
    return apiRequest<{ member: Member }>(`/api/v1/organizations/${orgId}/members`, {
      method: "POST",
      body: input,
    });
  },
  updateMemberRole(orgId: string, memberId: string, role: OrgRole) {
    return apiRequest<{ member: Member }>(
      `/api/v1/organizations/${orgId}/members/${memberId}`,
      {
        method: "PATCH",
        body: { role },
      }
    );
  },
  removeMember(orgId: string, memberId: string) {
    return apiRequest<{ message: string }>(
      `/api/v1/organizations/${orgId}/members/${memberId}`,
      {
        method: "DELETE",
      }
    );
  },
  listActivity(orgId: string, limit = 15, offset = 0) {
    return apiRequest<{
      activityLogs: ActivityLog[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/organizations/${orgId}/activity?limit=${limit}&offset=${offset}`);
  },
};

export const projectsApi = {
  list(
    orgId: string,
    options?: ProjectStatus | { status?: ProjectStatus; limit?: number; offset?: number }
  ) {
    const normalized =
      typeof options === "string"
        ? { status: options }
        : (options ?? {});
    const params = new URLSearchParams({
      limit: String(normalized.limit ?? 50),
      offset: String(normalized.offset ?? 0),
    });
    if (normalized.status) {
      params.set("status", normalized.status);
    }
    return apiRequest<{
      projects: Project[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/organizations/${orgId}/projects?${params.toString()}`);
  },
  create(orgId: string, input: { name: string; description: string }) {
    return apiRequest<{ project: Project }>(`/api/v1/organizations/${orgId}/projects`, {
      method: "POST",
      body: input,
    });
  },
  update(
    orgId: string,
    projectId: string,
    input: { name?: string; description?: string; status?: ProjectStatus }
  ) {
    return apiRequest<{ project: Project }>(
      `/api/v1/organizations/${orgId}/projects/${projectId}`,
      {
        method: "PATCH",
        body: input,
      }
    );
  },
};

export const tasksApi = {
  list(
    orgId: string,
    filters: {
      projectId?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      limit?: number;
      offset?: number;
    } = {}
  ) {
    const params = new URLSearchParams({
      limit: String(filters.limit ?? 50),
      offset: String(filters.offset ?? 0),
    });
    if (filters.projectId) params.set("projectId", filters.projectId);
    if (filters.status) params.set("status", filters.status);
    if (filters.priority) params.set("priority", filters.priority);
    return apiRequest<{
      tasks: Task[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/organizations/${orgId}/tasks?${params.toString()}`);
  },
  getOne(orgId: string, taskId: string) {
    return apiRequest<{ task: Task }>(`/api/v1/organizations/${orgId}/tasks/${taskId}`);
  },
  create(
    orgId: string,
    input: {
      projectId: string;
      title: string;
      description: string;
      status: TaskStatus;
      priority: TaskPriority;
      assignedTo?: string | null;
      dueDate?: string | null;
    }
  ) {
    return apiRequest<{ task: Task }>(`/api/v1/organizations/${orgId}/tasks`, {
      method: "POST",
      body: input,
    });
  },
  update(
    orgId: string,
    taskId: string,
    input: {
      version: number;
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      assignedTo?: string | null;
      dueDate?: string | null;
    }
  ) {
    return apiRequest<{ task: Task }>(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
      method: "PATCH",
      body: input,
    });
  },
  listComments(orgId: string, taskId: string, limit = 50, offset = 0) {
    return apiRequest<{
      comments: TaskComment[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments?limit=${limit}&offset=${offset}`);
  },
  createComment(orgId: string, taskId: string, body: string) {
    return apiRequest<{ comment: TaskComment }>(
      `/api/v1/organizations/${orgId}/tasks/${taskId}/comments`,
      {
        method: "POST",
        body: { body },
      }
    );
  },
  updateComment(orgId: string, taskId: string, commentId: string, body: string) {
    return apiRequest<{ comment: TaskComment }>(
      `/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`,
      {
        method: "PATCH",
        body: { body },
      }
    );
  },
  deleteComment(orgId: string, taskId: string, commentId: string) {
    return apiRequest<{ message: string }>(
      `/api/v1/organizations/${orgId}/tasks/${taskId}/comments/${commentId}`,
      {
        method: "DELETE",
      }
    );
  },
};

export const notificationsApi = {
  list(orgId: string, limit = 15, offset = 0) {
    return apiRequest<{
      notifications: NotificationItem[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/organizations/${orgId}/notifications?limit=${limit}&offset=${offset}`);
  },
  processJobs(orgId: string, limit = 25) {
    return apiRequest<{ result: WorkerProcessResult }>(
      `/api/v1/organizations/${orgId}/notification-jobs/process`,
      {
        method: "POST",
        body: { limit },
      }
    );
  },
};

export const analyticsApi = {
  getSummary(orgId: string) {
    return apiRequest<{ summary: AnalyticsSummary }>(
      `/api/v1/organizations/${orgId}/analytics/summary`
    );
  },
};

export const platformApi = {
  listOrganizations(limit = 50, offset = 0) {
    return apiRequest<{
      organizations: PlatformOrganizationSummary[];
      pagination?: { limit: number; offset: number };
    }>(`/api/v1/platform/organizations?limit=${limit}&offset=${offset}`);
  },
  updateOrganizationStatus(orgId: string, status: OrgStatus) {
    return apiRequest<{ organization: Organization }>(
      `/api/v1/platform/organizations/${orgId}/status`,
      {
        method: "PATCH",
        body: { status },
      }
    );
  },
};
