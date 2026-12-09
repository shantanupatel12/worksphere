import { env } from "../config/env.js";
import { listMembersByOrg } from "../repositories/organization.repository.js";
import { listTasksByOrg, type TaskPriority, type TaskStatus } from "../repositories/task.repository.js";
import { AppError } from "../utils/errors.js";
import { fastApiAnalyticsSummarySchema } from "../validation/analytics.validation.js";

export const ANALYTICS_MAX_TASKS = 10_000;

export type AnalyticsHealthStatus = "healthy" | "at_risk" | "critical";

export interface EnrichedAssigneeWorkload {
  assignee: string;
  assigneeName: string | null;
  assigneeEmail: string | null;
  total: number;
  open: number;
  done: number;
  overdue: number;
}

export interface OrganizationAnalyticsSummary {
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
  workloadByAssignee: EnrichedAssigneeWorkload[];
}

interface AnalyticsRuntimeConfig {
  serviceUrl: string;
  serviceKey: string;
  timeoutMs: number;
}

const isPlaceholder = (value: string): boolean => /replace[-_]with/i.test(value);

function resolveAnalyticsConfig(): AnalyticsRuntimeConfig {
  const rawUrl = (process.env.ANALYTICS_SERVICE_URL ?? env.ANALYTICS_SERVICE_URL).trim();
  const rawKey = (process.env.ANALYTICS_SERVICE_KEY ?? env.ANALYTICS_SERVICE_KEY).trim();
  const rawTimeout = process.env.ANALYTICS_SERVICE_TIMEOUT_MS;
  const parsedTimeout =
    rawTimeout !== undefined ? Number(rawTimeout) : env.ANALYTICS_SERVICE_TIMEOUT_MS;
  const timeoutMs =
    Number.isInteger(parsedTimeout) && parsedTimeout >= 500 && parsedTimeout <= 60000
      ? parsedTimeout
      : env.ANALYTICS_SERVICE_TIMEOUT_MS;

  if (!rawUrl || !rawKey || isPlaceholder(rawUrl) || isPlaceholder(rawKey)) {
    throw new AppError(
      503,
      "ANALYTICS_NOT_CONFIGURED",
      "Analytics service is not configured on the API server"
    );
  }

  let normalizedUrl: string;
  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
    normalizedUrl = rawUrl.replace(/\/+$/, "");
  } catch {
    throw new AppError(
      503,
      "ANALYTICS_NOT_CONFIGURED",
      "Analytics service URL is invalid"
    );
  }

  return {
    serviceUrl: normalizedUrl,
    serviceKey: rawKey,
    timeoutMs,
  };
}

export async function getOrganizationAnalyticsSummary(input: {
  organizationId: string;
  organizationName: string;
}): Promise<OrganizationAnalyticsSummary> {
  const config = resolveAnalyticsConfig();

  // Fetch limit + 1 so we detect > 10,000 tasks explicitly instead of truncating silently
  const [tasks, members] = await Promise.all([
    listTasksByOrg({
      organizationId: input.organizationId,
      limit: ANALYTICS_MAX_TASKS + 1,
      offset: 0,
    }),
    listMembersByOrg(input.organizationId),
  ]);

  if (tasks.length > ANALYTICS_MAX_TASKS) {
    throw new AppError(
      422,
      "ANALYTICS_TASK_LIMIT_EXCEEDED",
      `Organization exceeds the ${ANALYTICS_MAX_TASKS.toLocaleString("en-US")} task analytics limit`
    );
  }

  const upstreamPayload = {
    organizationId: input.organizationId,
    asOf: new Date().toISOString(),
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      assignedTo: task.assignedTo,
      dueDate: task.dueDate ? task.dueDate.toISOString() : null,
      createdAt: task.createdAt ? task.createdAt.toISOString() : null,
      // tasks table does not store completed_at; never invent cycle times
      completedAt: null,
    })),
  };

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, config.timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${config.serviceUrl}/api/v1/analytics/summary`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Key": config.serviceKey,
      },
      body: JSON.stringify(upstreamPayload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new AppError(
        504,
        "ANALYTICS_TIMEOUT",
        "Analytics service request timed out. Please retry."
      );
    }
    throw new AppError(
      503,
      "ANALYTICS_UNAVAILABLE",
      "Analytics service is currently unavailable"
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  if (!response.ok) {
    if (response.status === 503) {
      throw new AppError(
        503,
        "ANALYTICS_UNAVAILABLE",
        "Analytics service is temporarily unavailable"
      );
    }
    throw new AppError(
      502,
      "ANALYTICS_UPSTREAM_ERROR",
      "Analytics service returned an unexpected error"
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new AppError(
      502,
      "ANALYTICS_INVALID_RESPONSE",
      "Analytics service returned an invalid response"
    );
  }

  const parsed = fastApiAnalyticsSummarySchema.safeParse(rawJson);
  if (!parsed.success || parsed.data.organizationId !== input.organizationId) {
    throw new AppError(
      502,
      "ANALYTICS_INVALID_RESPONSE",
      "Analytics service response failed validation"
    );
  }

  const memberByUserId = new Map(
    members.map((member) => [
      member.userId,
      { fullName: member.fullName, email: member.email },
    ])
  );

  const workloadByAssignee: EnrichedAssigneeWorkload[] = parsed.data.workloadByAssignee.map(
    (entry) => {
      if (entry.assignee === "unassigned") {
        return {
          ...entry,
          assigneeName: null,
          assigneeEmail: null,
        };
      }
      const member = memberByUserId.get(entry.assignee);
      return {
        ...entry,
        assigneeName: member?.fullName ?? null,
        assigneeEmail: member?.email ?? null,
      };
    }
  );

  return {
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    totalTasks: parsed.data.totalTasks,
    completedTasks: parsed.data.byStatus.done,
    byStatus: parsed.data.byStatus,
    byPriority: parsed.data.byPriority,
    overdueCount: parsed.data.overdueCount,
    completionRate: parsed.data.completionRate,
    avgCycleTimeHours: parsed.data.avgCycleTimeHours,
    healthStatus: parsed.data.healthStatus,
    workloadByAssignee,
  };
}
