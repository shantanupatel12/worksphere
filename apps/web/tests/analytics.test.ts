import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AnalyticsView,
  fetchAnalyticsViewState,
} from "../src/components/AnalyticsView";
import { clearStoredTokens, setStoredTokens } from "../src/lib/session";
import type { AnalyticsSummary } from "../src/types/api";

const SAMPLE_SUMMARY: AnalyticsSummary = {
  organizationId: "org-1",
  organizationName: "Acme Corp",
  totalTasks: 8,
  completedTasks: 3,
  byStatus: {
    todo: 2,
    in_progress: 2,
    in_review: 1,
    done: 3,
  },
  byPriority: {
    low: 1,
    medium: 3,
    high: 2,
    urgent: 2,
  },
  overdueCount: 2,
  completionRate: 37.5,
  avgCycleTimeHours: null,
  healthStatus: "at_risk",
  workloadByAssignee: [
    {
      assignee: "user-1",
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
};

describe("Frontend AnalyticsView rendering and retry workflow", () => {
  beforeEach(() => {
    clearStoredTokens();
    setStoredTokens({ accessToken: "valid-access", refreshToken: "refresh-v1" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders analytics metrics, distributions, health status, and unassigned workload", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnalyticsView, {
        organizationName: "Acme Corp",
        summary: SAMPLE_SUMMARY,
        loading: false,
        error: null,
        onRetry: () => undefined,
      })
    );

    expect(html).toContain("Acme Corp Analytics");
    expect(html).toContain("Total tasks");
    expect(html).toContain(">8<");
    expect(html).toContain("Completed tasks");
    expect(html).toContain(">3<");
    expect(html).toContain("Completion percentage");
    expect(html).toContain("37.5%");
    expect(html).toContain("Overdue tasks");
    expect(html).toContain(">2<");
    expect(html).toContain("Project health");
    expect(html).toContain("At Risk");
    expect(html).toContain("Task status distribution");
    expect(html).toContain("Priority distribution");
    expect(html).toContain("Team workload by assignee");
    expect(html).toContain("Alex Rivera");
    expect(html).toContain("alex@acme.test");
    expect(html).toContain("Unassigned");
    expect(html).toContain("Tasks without an assignee");
    expect(html).toContain("Cycle time is not reported");
  });

  it("renders loading skeleton state", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnalyticsView, {
        organizationName: "Acme Corp",
        summary: null,
        loading: true,
        error: null,
        onRetry: () => undefined,
      })
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Refreshing...");
  });

  it("renders empty state when organization has zero tasks", () => {
    const emptySummary: AnalyticsSummary = {
      organizationId: "org-1",
      organizationName: "Acme Corp",
      totalTasks: 0,
      completedTasks: 0,
      byStatus: { todo: 0, in_progress: 0, in_review: 0, done: 0 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 0 },
      overdueCount: 0,
      completionRate: 0,
      avgCycleTimeHours: null,
      healthStatus: "healthy",
      workloadByAssignee: [],
    };

    const html = renderToStaticMarkup(
      React.createElement(AnalyticsView, {
        organizationName: "Acme Corp",
        summary: emptySummary,
        loading: false,
        error: null,
        onRetry: () => undefined,
      })
    );

    expect(html).toContain("No tasks recorded yet");
    expect(html).toContain("Go to Projects");
    expect(html).toContain("Go to Tasks");
  });

  it("renders accessible error banner with Retry action", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnalyticsView, {
        organizationName: "Acme Corp",
        summary: null,
        loading: false,
        error: "Analytics service is currently unavailable",
        onRetry: () => undefined,
      })
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("Unable to load analytics");
    expect(html).toContain("Analytics service is currently unavailable");
    expect(html).toContain(">Retry<");
  });

  it("recovers from error state when retry triggers fetchAnalyticsViewState again", async () => {
    let attempts = 0;
    const fetchMock = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({
            error: {
              code: "ANALYTICS_UNAVAILABLE",
              message: "Analytics service is temporarily unavailable",
            },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ summary: SAMPLE_SUMMARY }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstAttempt = await fetchAnalyticsViewState("org-1");
    expect(firstAttempt).toEqual({
      summary: null,
      loading: false,
      error: "Analytics service is temporarily unavailable",
    });

    const retryAttempt = await fetchAnalyticsViewState("org-1", firstAttempt.summary);
    expect(attempts).toBe(2);
    expect(retryAttempt).toEqual({
      summary: SAMPLE_SUMMARY,
      loading: false,
      error: null,
    });
  });
});
