import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiRequest,
  extractVersionConflict,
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
  isReadOnlyRole,
} from "../src/lib/permissions";
import {
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "../src/lib/session";
import {
  createOrgFormSchema,
  loginFormSchema,
  registerFormSchema,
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
});
