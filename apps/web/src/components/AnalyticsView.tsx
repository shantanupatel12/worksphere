"use client";

import Link from "next/link";
import React from "react";
import { analyticsApi, formatApiErrorMessage } from "@/lib/api";
import type { AnalyticsHealthStatus, AnalyticsSummary } from "@/types/api";
import {
  CardSkeleton,
  CompletionProgressRing,
  KpiCard,
  PriorityDistributionBars,
  TaskStatusBreakdown,
} from "./DashboardVisuals";

export interface AnalyticsViewState {
  summary: AnalyticsSummary | null;
  loading: boolean;
  error: string | null;
}

export const INITIAL_ANALYTICS_VIEW_STATE: AnalyticsViewState = {
  summary: null,
  loading: false,
  error: null,
};

export async function fetchAnalyticsViewState(
  orgId: string,
  previousSummary: AnalyticsSummary | null = null
): Promise<AnalyticsViewState> {
  try {
    const res = await analyticsApi.getSummary(orgId);
    return {
      summary: res.summary,
      loading: false,
      error: null,
    };
  } catch (err) {
    return {
      summary: previousSummary,
      loading: false,
      error: formatApiErrorMessage(err, "Failed to load organization analytics"),
    };
  }
}

const HEALTH_BADGE_MAP: Record<
  AnalyticsHealthStatus,
  { label: string; hint: string; badgeClass: string; accent: "emerald" | "amber" | "rose" }
> = {
  healthy: {
    label: "Healthy",
    hint: "Overdue rate <= 15%",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    accent: "emerald",
  },
  at_risk: {
    label: "At Risk",
    hint: "Overdue rate > 15%",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    accent: "amber",
  },
  critical: {
    label: "Critical",
    hint: "Overdue rate > 35%",
    badgeClass: "bg-rose-50 text-rose-700 ring-rose-200",
    accent: "rose",
  },
};

function TotalTasksIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M4.5 5.5l1.5 1.5 3-3M4.5 10.5l1.5 1.5 3-3M11.5 5.5h5M11.5 10.5h5M4.5 15.5h12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DoneTasksIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M7 10.2l2 2 4-4.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PercentIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M14.5 5.5l-9 9"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="6.5" cy="6.5" r="1.75" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="13.5" cy="13.5" r="1.75" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function OverdueIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M10 6.5v4l2.5 1.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HealthIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M3 10.5h3l2-4.5 3.5 8 2-3.5H17"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AnalyticsView({
  organizationName,
  summary,
  loading,
  error,
  onRetry,
}: {
  organizationName: string;
  summary: AnalyticsSummary | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const healthMeta = summary ? HEALTH_BADGE_MAP[summary.healthStatus] : HEALTH_BADGE_MAP.healthy;
  const isInitialLoading = loading && !summary;
  const isEmpty = !loading && !error && summary !== null && summary.totalTasks === 0;

  return (
    <div className="ws-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-white to-violet-50/80 p-6 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Workspace Analytics
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {organizationName} Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live delivery metrics computed from PostgreSQL tasks via the FastAPI analytics service.
          </p>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 shadow-sm transition-colors duration-150 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {loading ? "Refreshing..." : "Refresh analytics"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-sm"
        >
          <div>
            <p className="font-semibold">Unable to load analytics</p>
            <p className="mt-0.5 text-rose-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-rose-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {loading ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      {isInitialLoading && (
        <div aria-busy="true" aria-label="Loading analytics" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard label="Total tasks" value="—" icon={<TotalTasksIcon />} loading />
            <KpiCard label="Completed tasks" value="—" icon={<DoneTasksIcon />} loading accent="emerald" />
            <KpiCard label="Completion rate" value="—" icon={<PercentIcon />} loading accent="violet" />
            <KpiCard label="Overdue tasks" value="—" icon={<OverdueIcon />} loading accent="amber" />
            <KpiCard label="Project health" value="—" icon={<HealthIcon />} loading />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
              <CardSkeleton rows={4} />
            </section>
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
              <CardSkeleton rows={4} />
            </section>
          </div>
        </div>
      )}

      {isEmpty && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard label="Total tasks" value={0} icon={<TotalTasksIcon />} />
            <KpiCard label="Completed tasks" value={0} icon={<DoneTasksIcon />} accent="emerald" />
            <KpiCard label="Completion rate" value="0%" icon={<PercentIcon />} accent="violet" />
            <KpiCard label="Overdue tasks" value={0} icon={<OverdueIcon />} accent="indigo" />
            <KpiCard
              label="Project health"
              value={healthMeta.label}
              hint={healthMeta.hint}
              icon={<HealthIcon />}
              accent={healthMeta.accent}
            />
          </div>

          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">No tasks recorded yet</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {organizationName} does not have any tasks yet. Create a project and add tasks to see
              status breakdown, priority mix, and team workload.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                href="/projects"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Go to Projects
              </Link>
              <Link
                href="/tasks"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Go to Tasks
              </Link>
            </div>
          </section>
        </div>
      )}

      {summary && summary.totalTasks > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard
              label="Total tasks"
              value={summary.totalTasks}
              hint="All tasks in workspace"
              icon={<TotalTasksIcon />}
              loading={loading}
            />
            <KpiCard
              label="Completed tasks"
              value={summary.completedTasks}
              hint="Tasks marked done"
              icon={<DoneTasksIcon />}
              accent="emerald"
              loading={loading}
            />
            <KpiCard
              label="Completion percentage"
              value={`${summary.completionRate}%`}
              hint={`${summary.completedTasks} of ${summary.totalTasks} done`}
              icon={<PercentIcon />}
              accent="violet"
              loading={loading}
            />
            <KpiCard
              label="Overdue tasks"
              value={summary.overdueCount}
              hint="Open tasks past due date"
              icon={<OverdueIcon />}
              accent={summary.overdueCount > 0 ? "rose" : "indigo"}
              loading={loading}
            />
            <KpiCard
              label="Project health"
              value={healthMeta.label}
              hint={healthMeta.hint}
              icon={<HealthIcon />}
              accent={healthMeta.accent}
              loading={loading}
              footer={
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${healthMeta.badgeClass}`}
                >
                  {healthMeta.label}
                </span>
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Task status distribution
                  </h2>
                  <p className="text-xs text-slate-500">
                    Workflow progress across todo, in_progress, in_review, and done
                  </p>
                </div>
              </div>

              <div className="mb-5">
                <CompletionProgressRing
                  percentage={summary.completionRate}
                  done={summary.completedTasks}
                  total={summary.totalTasks}
                />
              </div>

              <TaskStatusBreakdown statusCounts={summary.byStatus} total={summary.totalTasks} />

              <p className="mt-4 text-xs text-slate-500">
                {summary.avgCycleTimeHours === null
                  ? "Cycle time is not reported because task completion timestamps are not stored."
                  : `Average cycle time: ${summary.avgCycleTimeHours} hours`}
              </p>
            </section>

            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Priority distribution
                </h2>
                <p className="text-xs text-slate-500">
                  Task urgency breakdown across urgent, high, medium, and low
                </p>
              </div>
              <PriorityDistributionBars
                priorityCounts={summary.byPriority}
                total={summary.totalTasks}
              />
            </section>
          </div>

          <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Team workload by assignee
                </h2>
                <p className="text-xs text-slate-500">
                  Open, completed, and overdue task counts per member (including unassigned work)
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500">
                {summary.workloadByAssignee.length}{" "}
                {summary.workloadByAssignee.length === 1 ? "bucket" : "buckets"}
              </span>
            </div>

            {summary.workloadByAssignee.length === 0 ? (
              <p className="text-sm text-slate-500">No assignee workload records available.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead>
                    <tr className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th scope="col" className="py-2.5 pr-4">
                        Assignee
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Total
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Open
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Done
                      </th>
                      <th scope="col" className="pl-3 py-2.5 text-right">
                        Overdue
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.workloadByAssignee.map((row) => {
                      const isUnassigned = row.assignee === "unassigned";
                      return (
                        <tr key={row.assignee} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4">
                            {isUnassigned ? (
                              <div>
                                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
                                  Unassigned
                                </span>
                                <p className="mt-0.5 text-xs text-slate-500">
                                  Tasks without an assignee
                                </p>
                              </div>
                            ) : (
                              <div>
                                <p className="font-semibold text-slate-900">
                                  {row.assigneeName ?? row.assignee}
                                </p>
                                {row.assigneeEmail && (
                                  <p className="text-xs text-slate-500">{row.assigneeEmail}</p>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-900">
                            {row.total}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-700">{row.open}</td>
                          <td className="px-3 py-3 text-right text-emerald-700 font-medium">
                            {row.done}
                          </td>
                          <td className="pl-3 py-3 text-right">
                            <span
                              className={
                                row.overdue > 0
                                  ? "font-semibold text-rose-700"
                                  : "text-slate-600"
                              }
                            >
                              {row.overdue}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
