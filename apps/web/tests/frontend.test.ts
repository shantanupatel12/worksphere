import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeWorkspaceMetrics,
  isTaskOverdue,
} from "../src/components/DashboardVisuals";
import { slicePaginatedItems } from "../src/components/PaginationControls";
import {
  ApiError,
  apiRequest,
  extractVersionConflict,
  formatApiErrorMessage,
  notificationsApi,
  organizationsApi,
  platformApi,
  projectsApi,
  setSessionExpiredHandler,
  tasksApi,
} from "../src/lib/api";
import {
  canCreateOrAssignTasks,
  canEditTaskFields,
  canManageOrgAndMembers,
  canManageProjects,
  canProcessNotificationJobs,
  canViewActivityLogs,
  getEffectiveViewRole,
  getSidebarNavItems,
  isReadOnlyRole,
} from "../src/lib/permissions";
import {
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "../src/lib/session";
import {
  createOrgFormSchema,
  createTaskFormSchema,
  loginFormSchema,
  registerFormSchema,
  toDateInputValue,
  toUtcDueDateIso,
} from "../src/lib/validation";

describe("Frontend permissions, API client, 409 conflict extraction & validation", () => {
  beforeEach(() => {
    clearStoredTokens();
    setSessionExpiredHandler(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces role-aware UI permissions matching backend RBAC", () => {
    expect(canManageOrgAndMembers("owner")).toBe(true);
    expect(canManageOrgAndMembers("project_manager")).toBe(false);

    expect(canManageProjects("project_manager")).toBe(true);
    expect(canManageProjects("member")).toBe(false);
    expect(canManageProjects("auditor")).toBe(false);

    expect(canCreateOrAssignTasks("project_manager")).toBe(true);
    expect(canCreateOrAssignTasks("member")).toBe(false);

    expect(canEditTaskFields("member")).toBe(true);
    expect(canEditTaskFields("auditor")).toBe(false);

    expect(canViewActivityLogs("auditor")).toBe(true);
    expect(canViewActivityLogs("member")).toBe(false);

    expect(canProcessNotificationJobs("project_manager")).toBe(true);
    expect(canProcessNotificationJobs("member")).toBe(false);

    expect(isReadOnlyRole("auditor")).toBe(true);
  });

  it("derives effective view role and role-specific sidebar navigation items", () => {
    expect(getEffectiveViewRole({ platformRole: "platform_admin", orgRole: null })).toBe(
      "platform_admin"
    );
    expect(getEffectiveViewRole({ platformRole: "platform_admin", orgRole: "owner" })).toBe(
      "owner"
    );
    expect(getEffectiveViewRole({ platformRole: "user", orgRole: "project_manager" })).toBe(
      "project_manager"
    );
    expect(getEffectiveViewRole({ platformRole: "user", orgRole: "auditor" })).toBe("auditor");
    expect(getEffectiveViewRole({ platformRole: "user", orgRole: null })).toBe("member");

    const adminNav = getSidebarNavItems({ platformRole: "platform_admin", orgRole: null });
    expect(adminNav.map((i) => i.label)).toEqual(["Platform Admin", "Dashboard"]);
    expect(adminNav.map((i) => i.section)).toEqual(["Platform", "Workspace"]);

    const ownerNav = getSidebarNavItems({ platformRole: "user", orgRole: "owner" });
    expect(ownerNav.map((i) => i.label)).toEqual(["Dashboard", "Projects", "Tasks", "Analytics"]);
    expect(ownerNav[0]?.section).toBe("Overview");
    expect(ownerNav.every((i) => !i.readOnly)).toBe(true);

    const pmNav = getSidebarNavItems({ platformRole: "user", orgRole: "project_manager" });
    expect(pmNav.map((i) => i.label)).toEqual(["Dashboard", "Projects", "Tasks", "Analytics"]);
    expect(pmNav[0]?.section).toBe("Delivery");

    const memberNav = getSidebarNavItems({ platformRole: "user", orgRole: "member" });
    expect(memberNav.map((i) => i.label)).toEqual(["Dashboard", "Projects", "Tasks", "Analytics"]);
    expect(memberNav[0]?.section).toBe("My Work");
    expect(memberNav.find((i) => i.href === "/projects")?.readOnly).toBe(true);

    const auditorNav = getSidebarNavItems({ platformRole: "user", orgRole: "auditor" });
    expect(auditorNav.map((i) => i.label)).toEqual(["Dashboard", "Projects", "Tasks", "Analytics"]);
    expect(auditorNav[0]?.section).toBe("Audit & Compliance");
    expect(auditorNav.every((i) => i.readOnly === true)).toBe(true);
  });

  it("deduplicates concurrent 401 token refresh calls and updates stored tokens", async () => {
    setStoredTokens({ accessToken: "expired-access", refreshToken: "refresh-v1" });

    let refreshCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        refreshCount += 1;
        return new Response(
          JSON.stringify({
            accessToken: "fresh-access",
            refreshToken: "refresh-v2",
            expiresIn: 900,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (authHeader === "Bearer expired-access") {
        return new Response(
          JSON.stringify({
            error: { code: "ACCESS_TOKEN_EXPIRED", message: "Access token has expired" },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    const [resA, resB] = await Promise.all([
      apiRequest<{ ok: boolean }>("/api/v1/organizations"),
      apiRequest<{ ok: boolean }>("/api/v1/auth/me"),
    ]);

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    expect(refreshCount).toBe(1);
    expect(getStoredTokens()).toEqual({
      accessToken: "fresh-access",
      refreshToken: "refresh-v2",
    });
  });

  it("clears session when refresh fails", async () => {
    setStoredTokens({ accessToken: "expired-access", refreshToken: "revoked-refresh" });
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/refresh")) {
          return new Response(
            JSON.stringify({
              error: { code: "REFRESH_TOKEN_REUSED", message: "Refresh token reuse detected" },
            }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            error: { code: "ACCESS_TOKEN_EXPIRED", message: "Access token has expired" },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    await expect(apiRequest("/api/v1/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(getStoredTokens()).toBeNull();
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("extracts HTTP 409 VERSION_CONFLICT details from backend task update error", async () => {
    setStoredTokens({ accessToken: "valid-access", refreshToken: "refresh-v1" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: {
              code: "VERSION_CONFLICT",
              message: "Task was modified by another request",
              requestId: "req-123",
              details: { currentVersion: 4 },
            },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    try {
      await tasksApi.update("org-1", "task-1", { version: 2, status: "done" });
      throw new Error("Expected conflict error");
    } catch (err) {
      const conflict = extractVersionConflict(err);
      expect(conflict).toEqual({
        isConflict: true,
        currentVersion: 4,
        message: "Task was modified by another request",
      });
    }
  });

  it("validates login, register, and organization slug schemas", () => {
    expect(loginFormSchema.safeParse({ email: "bad", password: "" }).success).toBe(false);
    expect(
      registerFormSchema.safeParse({
        fullName: "Asha",
        email: "asha@example.com",
        password: "Password123!",
      }).success
    ).toBe(true);
    expect(
      createOrgFormSchema.safeParse({ name: "Acme", slug: "Invalid Slug!" }).success
    ).toBe(false);
  });

  it("computes client-side workspace metrics, overdue tasks, and role watchlists", () => {
    const nowMs = Date.parse("2026-12-06T12:00:00.000Z");
    const projects = [
      {
        id: "p1",
        organizationId: "org1",
        name: "Alpha",
        description: "",
        status: "active" as const,
        createdBy: "u1",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p2",
        organizationId: "org1",
        name: "Beta",
        description: "",
        status: "completed" as const,
        createdBy: "u1",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ];
    const tasks = [
      {
        id: "t1",
        organizationId: "org1",
        projectId: "p1",
        title: "Overdue assigned task",
        description: "",
        status: "in_progress" as const,
        priority: "medium" as const,
        assignedTo: "u-member",
        createdBy: "u1",
        dueDate: "2026-12-05T12:00:00.000Z",
        version: 1,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "t2",
        organizationId: "org1",
        projectId: "p1",
        title: "Urgent task",
        description: "",
        status: "todo" as const,
        priority: "urgent" as const,
        assignedTo: "u-pm",
        createdBy: "u1",
        dueDate: "2026-12-10T12:00:00.000Z",
        version: 1,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "t3",
        organizationId: "org1",
        projectId: "p2",
        title: "Completed past due task",
        description: "",
        status: "done" as const,
        priority: "high" as const,
        assignedTo: "u-member",
        createdBy: "u1",
        dueDate: "2026-12-02T12:00:00.000Z",
        version: 2,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    expect(isTaskOverdue(tasks[0]!, nowMs)).toBe(true);
    expect(isTaskOverdue(tasks[2]!, nowMs)).toBe(false);

    const metrics = computeWorkspaceMetrics(projects, tasks, "u-member", nowMs);
    expect(metrics.totalProjects).toBe(2);
    expect(metrics.activeProjects).toBe(1);
    expect(metrics.completedProjects).toBe(1);
    expect(metrics.totalTasks).toBe(3);
    expect(metrics.openTasks).toBe(2);
    expect(metrics.doneTasks).toBe(1);
    expect(metrics.overdueTasks).toBe(1);
    expect(metrics.completionRate).toBe(33);
    expect(metrics.myAssignedTasks.map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(metrics.watchlistTasks.map((t) => t.id)).toEqual(["t1", "t2"]);
  });

  it("converts task due dates to UTC ISO strings, clears to null, and slices limit+1 pages", () => {
    const iso = toUtcDueDateIso("2026-12-20");
    expect(iso).toBe("2026-12-20T23:59:59.000Z");
    expect(toDateInputValue(iso)).toBe("2026-12-20");
    expect(toUtcDueDateIso("")).toBeNull();
    expect(toUtcDueDateIso("   ")).toBeNull();
    expect(toDateInputValue(null)).toBe("");

    expect(
      createTaskFormSchema.safeParse({
        projectId: "11111111-1111-4111-8111-111111111111",
        title: "Due date schema check",
        dueDate: iso,
      }).success
    ).toBe(true);
    expect(
      createTaskFormSchema.safeParse({
        projectId: "11111111-1111-4111-8111-111111111111",
        title: "Cleared due date",
        dueDate: null,
      }).success
    ).toBe(true);

    expect(slicePaginatedItems([1, 2, 3, 4], 3)).toEqual({
      pageItems: [1, 2, 3],
      hasNext: true,
    });
    expect(slicePaginatedItems([1, 2, 3], 3)).toEqual({
      pageItems: [1, 2, 3],
      hasNext: false,
    });
  });

  it("calls member management, dueDate, and paginated list endpoints and maps LAST_OWNER_REQUIRED", async () => {
    setStoredTokens({ accessToken: "valid-access", refreshToken: "refresh-v1" });

    const calls: { url: string; method: string; body?: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
        calls.push({ url, method, body });

        if (method === "DELETE" && url.includes("/members/m-last-owner")) {
          return new Response(
            JSON.stringify({
              error: {
                code: "LAST_OWNER_REQUIRED",
                message: "Cannot remove the last owner of an organization",
                requestId: "req-last-owner",
              },
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }

        if (method === "DELETE") {
          return new Response(
            JSON.stringify({ message: "Member removed successfully" }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    await organizationsApi.updateMemberRole("org-1", "m-1", "project_manager");
    const removed = await organizationsApi.removeMember("org-1", "m-2");
    expect(removed.message).toBe("Member removed successfully");

    await projectsApi.list("org-1", { status: "active", limit: 11, offset: 10 });
    await tasksApi.list("org-1", { priority: "high", limit: 11, offset: 20 });
    await tasksApi.create("org-1", {
      projectId: "proj-1",
      title: "Dated task",
      description: "",
      status: "todo",
      priority: "medium",
      dueDate: "2026-12-20T23:59:59.000Z",
    });
    await tasksApi.update("org-1", "task-1", { version: 1, dueDate: null });
    await notificationsApi.list("org-1", 6, 5);
    await organizationsApi.listActivity("org-1", 6, 5);
    await platformApi.listOrganizations(11, 10);

    expect(calls[0]).toEqual({
      url: "http://localhost:4000/api/v1/organizations/org-1/members/m-1",
      method: "PATCH",
      body: { role: "project_manager" },
    });
    expect(calls[1]).toEqual({
      url: "http://localhost:4000/api/v1/organizations/org-1/members/m-2",
      method: "DELETE",
      body: undefined,
    });
    expect(calls[2]?.url).toBe(
      "http://localhost:4000/api/v1/organizations/org-1/projects?limit=11&offset=10&status=active"
    );
    expect(calls[3]?.url).toBe(
      "http://localhost:4000/api/v1/organizations/org-1/tasks?limit=11&offset=20&priority=high"
    );
    expect(calls[4]?.body).toMatchObject({ dueDate: "2026-12-20T23:59:59.000Z" });
    expect(calls[5]?.body).toEqual({ version: 1, dueDate: null });
    expect(calls[6]?.url).toBe(
      "http://localhost:4000/api/v1/organizations/org-1/notifications?limit=6&offset=5"
    );
    expect(calls[7]?.url).toBe(
      "http://localhost:4000/api/v1/organizations/org-1/activity?limit=6&offset=5"
    );
    expect(calls[8]?.url).toBe(
      "http://localhost:4000/api/v1/platform/organizations?limit=11&offset=10"
    );

    await tasksApi.listComments("org-1", "task-1", 25, 0);
    await tasksApi.createComment("org-1", "task-1", "Looks good");
    await tasksApi.updateComment("org-1", "task-1", "c-1", "Edited");
    await tasksApi.deleteComment("org-1", "task-1", "c-1");

    expect(calls[9]?.url).toBe(
      "http://localhost:4000/api/v1/organizations/org-1/tasks/task-1/comments?limit=25&offset=0"
    );
    expect(calls[10]).toEqual({
      url: "http://localhost:4000/api/v1/organizations/org-1/tasks/task-1/comments",
      method: "POST",
      body: { body: "Looks good" },
    });
    expect(calls[11]).toEqual({
      url: "http://localhost:4000/api/v1/organizations/org-1/tasks/task-1/comments/c-1",
      method: "PATCH",
      body: { body: "Edited" },
    });
    expect(calls[12]).toEqual({
      url: "http://localhost:4000/api/v1/organizations/org-1/tasks/task-1/comments/c-1",
      method: "DELETE",
      body: undefined,
    });

    try {
      await organizationsApi.removeMember("org-1", "m-last-owner");
      throw new Error("Expected LAST_OWNER_REQUIRED error");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(400);
      expect((err as ApiError).code).toBe("LAST_OWNER_REQUIRED");
      expect(formatApiErrorMessage(err, "Fallback")).toBe(
        "An organization must keep at least one owner."
      );
    }
  });
});
