export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "WorkSphere Core API",
    version: "1.0.0",
    description:
      "Multi-tenant project management and workflow automation REST API (Express + PostgreSQL).",
  },
  servers: [{ url: "/", description: "Current API host" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string", example: "Request validation failed" },
              requestId: { type: "string", example: "550e8400-e29b-41d4-a716-446655440000" },
              details: {},
            },
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Liveness check",
        responses: { "200": { description: "Service is alive" } },
      },
    },
    "/ready": {
      get: {
        tags: ["Health"],
        summary: "Readiness check (verifies PostgreSQL)",
        responses: {
          "200": { description: "Database reachable" },
          "503": { description: "Database unreachable" },
        },
      },
    },
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new user account",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "fullName", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  fullName: { type: "string" },
                  password: { type: "string", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "User created with access and refresh tokens" },
          "400": { description: "Validation error" },
          "409": { description: "Email already exists" },
          "429": { description: "RATE_LIMITED — registration rate limit exceeded (includes Retry-After header)" },
        },
      },
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Log in with email and password",
        responses: {
          "200": { description: "Authenticated tokens returned" },
          "401": { description: "Invalid credentials" },
          "429": { description: "RATE_LIMITED — login rate limit exceeded per ip + lowercased email (includes Retry-After header)" },
        },
      },
    },
    "/api/v1/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotate refresh token (with reuse detection)",
        responses: {
          "200": { description: "New token pair issued" },
          "401": { description: "Invalid, expired, or reused refresh token" },
          "429": { description: "RATE_LIMITED — refresh rate limit exceeded (includes Retry-After header)" },
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke refresh token in database",
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/api/v1/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current authenticated user",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "User profile" },
          "401": { description: "Missing or invalid access token" },
        },
      },
    },
    "/api/v1/organizations": {
      get: {
        tags: ["Organizations"],
        summary: "List organizations where the caller holds membership",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Organizations list" } },
      },
      post: {
        tags: ["Organizations"],
        summary: "Create organization and assign caller as owner",
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Organization created" },
          "409": { description: "Slug already exists" },
        },
      },
    },
    "/api/v1/organizations/{orgId}": {
      get: {
        tags: ["Organizations"],
        summary: "Get organization details and caller membership role",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: {
          "200": { description: "Organization details and membership role" },
          "403": { description: "Cross-tenant denied" },
          "404": { description: "Organization not found" },
        },
      },
      patch: {
        tags: ["Organizations"],
        summary: "Update organization name (owner only)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string", minLength: 1, maxLength: 120 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Organization updated" },
          "400": { description: "Validation error" },
          "403": { description: "Owner role required" },
          "404": { description: "Organization not found" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/members": {
      get: {
        tags: ["Memberships"],
        summary: "List organization members",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Members list" }, "403": { description: "Cross-tenant denied" } },
      },
      post: {
        tags: ["Memberships"],
        summary: "Add existing user to organization (owner only)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Member added" }, "403": { description: "Owner role required" } },
      },
    },
    "/api/v1/organizations/{orgId}/members/{memberId}": {
      patch: {
        tags: ["Memberships"],
        summary: "Update a member role (owner only)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["role"],
                properties: {
                  role: { type: "string", enum: ["owner", "project_manager", "member", "auditor"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Updated member record" },
          "400": { description: "LAST_OWNER_REQUIRED or validation error" },
          "403": { description: "Owner role required" },
          "404": { description: "Membership not found" },
        },
      },
      delete: {
        tags: ["Memberships"],
        summary: "Remove a member and atomically unassign same-tenant tasks (owner only)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "memberId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Member removed successfully" },
          "400": { description: "LAST_OWNER_REQUIRED — cannot remove the last owner" },
          "403": { description: "Owner role required" },
          "404": { description: "Membership not found" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/activity": {
      get: {
        tags: ["Organizations"],
        summary: "List tenant activity logs (owner, project_manager, auditor)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
        ],
        responses: {
          "200": { description: "Paginated activity logs" },
          "403": { description: "Insufficient role or cross-tenant denied" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/projects": {
      get: {
        tags: ["Projects"],
        summary: "List organization projects (supports status, limit, offset)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated projects" } },
      },
      post: {
        tags: ["Projects"],
        summary: "Create project (owner or project_manager)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Project created" }, "403": { description: "Insufficient role" } },
      },
    },
    "/api/v1/organizations/{orgId}/projects/{projectId}": {
      get: {
        tags: ["Projects"],
        summary: "Get project details",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Project record" },
          "403": { description: "Cross-tenant denied" },
          "404": { description: "Project not found" },
        },
      },
      patch: {
        tags: ["Projects"],
        summary: "Update project (owner or project_manager)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "projectId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string", minLength: 1, maxLength: 150 },
                  description: { type: "string", maxLength: 4000 },
                  status: { type: "string", enum: ["active", "completed", "archived"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Updated project record" },
          "400": { description: "Validation error" },
          "403": { description: "Insufficient role" },
          "404": { description: "Project not found" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/tasks": {
      get: {
        tags: ["Tasks"],
        summary: "List organization tasks (supports projectId, status, priority, limit, offset)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated tasks" } },
      },
      post: {
        tags: ["Tasks"],
        summary: "Create task (owner or project_manager)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["projectId", "title"],
                properties: {
                  projectId: { type: "string", format: "uuid" },
                  title: { type: "string", minLength: 1, maxLength: 200 },
                  description: { type: "string", maxLength: 4000 },
                  status: { type: "string", enum: ["todo", "in_progress", "in_review", "done"] },
                  priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
                  assignedTo: { type: "string", format: "uuid", nullable: true },
                  dueDate: { type: "string", format: "date-time", nullable: true },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Task created (v1)" } },
      },
    },
    "/api/v1/organizations/{orgId}/tasks/{taskId}": {
      get: {
        tags: ["Tasks"],
        summary: "Get task details",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Task record" }, "404": { description: "Task not found" } },
      },
      patch: {
        tags: ["Tasks"],
        summary: "Update task with optimistic concurrency version check",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["version"],
                properties: {
                  version: { type: "integer", minimum: 1 },
                  title: { type: "string", minLength: 1, maxLength: 200 },
                  description: { type: "string", maxLength: 4000 },
                  status: { type: "string", enum: ["todo", "in_progress", "in_review", "done"] },
                  priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
                  assignedTo: { type: "string", format: "uuid", nullable: true },
                  dueDate: { type: "string", format: "date-time", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Task updated and version incremented" },
          "409": { description: "VERSION_CONFLICT — stale version rejected without overwriting" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/tasks/{taskId}/comments": {
      get: {
        tags: ["Task Comments"],
        summary: "List comments on a task (all org roles)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
        ],
        responses: {
          "200": { description: "Paginated task comments" },
          "403": { description: "Cross-tenant denied" },
          "404": { description: "Task not found" },
        },
      },
      post: {
        tags: ["Task Comments"],
        summary: "Add a comment to a task (owner, project_manager, or member)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["body"],
                properties: {
                  body: { type: "string", minLength: 1, maxLength: 4000 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Comment created" },
          "400": { description: "Validation error" },
          "403": { description: "Auditor or cross-tenant denied" },
          "404": { description: "Task not found" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/tasks/{taskId}/comments/{commentId}": {
      patch: {
        tags: ["Task Comments"],
        summary: "Edit own comment on a task (author only)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "commentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["body"],
                properties: {
                  body: { type: "string", minLength: 1, maxLength: 4000 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Comment updated" },
          "403": { description: "Only author can edit or auditor denied" },
          "404": { description: "Task or comment not found" },
        },
      },
      delete: {
        tags: ["Task Comments"],
        summary: "Delete own comment on a task (author only)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "taskId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "commentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Comment deleted" },
          "403": { description: "Only author can delete or auditor denied" },
          "404": { description: "Task or comment not found" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/analytics/summary": {
      get: {
        tags: ["Analytics"],
        summary: "Get organization task analytics summary via FastAPI analytics service",
        description:
          "Verifies organization membership via PostgreSQL, loads up to 10,000 organization tasks (failing with 422 rather than silently truncating if exceeded), sends them server-to-server to FastAPI /api/v1/analytics/summary with X-Service-Key, validates the upstream response, and enriches member workload entries.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "orgId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": {
            description: "Analytics summary computed by FastAPI",
            content: {
              "application/json": {
                example: {
                  summary: {
                    organizationId: "550e8400-e29b-41d4-a716-446655440000",
                    organizationName: "Acme Corp",
                    totalTasks: 8,
                    completedTasks: 3,
                    byStatus: { todo: 2, in_progress: 2, in_review: 1, done: 3 },
                    byPriority: { low: 1, medium: 3, high: 2, urgent: 2 },
                    overdueCount: 2,
                    completionRate: 37.5,
                    avgCycleTimeHours: null,
                    healthStatus: "at_risk",
                    workloadByAssignee: [
                      {
                        assignee: "11111111-1111-1111-1111-111111111111",
                        assigneeName: "Alex Rivera",
                        assigneeEmail: "alex@acme.test",
                        total: 5,
                        open: 3,
                        done: 2,
                        overdue: 1,
                      },
                      {
                        assignee: "unassigned",
                        assigneeName: null,
                        assigneeEmail: null,
                        total: 3,
                        open: 2,
                        done: 1,
                        overdue: 1,
                      },
                    ],
                  },
                },
              },
            },
          },
          "401": { description: "Authentication required" },
          "403": { description: "ORG_ACCESS_DENIED or ORG_SUSPENDED" },
          "422": { description: "ANALYTICS_TASK_LIMIT_EXCEEDED (> 10,000 tasks in organization)" },
          "502": { description: "ANALYTICS_INVALID_RESPONSE or ANALYTICS_UPSTREAM_ERROR" },
          "503": { description: "ANALYTICS_NOT_CONFIGURED or ANALYTICS_UNAVAILABLE" },
          "504": { description: "ANALYTICS_TIMEOUT" },
        },
      },
    },
    "/api/v1/organizations/{orgId}/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "List caller's notifications in the organization",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Notifications list" } },
      },
    },
    "/api/v1/organizations/{orgId}/notification-jobs/process": {
      post: {
        tags: ["Notifications"],
        summary: "Process due notification jobs (owner or project_manager)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Job processing summary" } },
      },
    },
    "/api/v1/platform/organizations": {
      get: {
        tags: ["Platform Admin"],
        summary: "List all organizations across the platform (platform_admin only)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "All organizations" }, "403": { description: "Platform admin required" } },
      },
    },
    "/api/v1/platform/organizations/{orgId}/status": {
      patch: {
        tags: ["Platform Admin"],
        summary: "Activate or suspend an organization (platform_admin only)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Organization status updated" } },
      },
    },
  },
} as const;
