"use client";

import React from "react";
import type {
  OrgStatus,
  Project,
  ProjectStatus,
  Task,
  TaskPriority,
  TaskStatus,
} from "@/types/api";

export interface WorkspaceMetrics {
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
  totalTasks: number;
  openTasks: number;
  doneTasks: number;
  overdueTasks: number;
  completionRate: number;
  statusCounts: Record<TaskStatus, number>;
  priorityCounts: Record<TaskPriority, number>;
  myAssignedTasks: Task[];
  watchlistTasks: Task[];
}

export function isTaskOverdue(task: Task, nowMs = Date.now()): boolean {
  if (!task.dueDate || task.status === "done") return false;
  const dueMs = Date.parse(task.dueDate);
  return Number.isFinite(dueMs) && dueMs < nowMs;
}

export function computeWorkspaceMetrics(
  projects: Project[],
  tasks: Task[],
  currentUserId?: string | null,
  nowMs = Date.now()
): WorkspaceMetrics {
  const statusCounts: Record<TaskStatus, number> = {
    todo: 0,
    in_progress: 0,
    in_review: 0,
    done: 0,
  };
  const priorityCounts: Record<TaskPriority, number> = {
    low: 0,
    medium: 0,
    high: 0,
    urgent: 0,
  };

  let overdueTasks = 0;
  const myAssignedTasks: Task[] = [];
  const watchlistTasks: Task[] = [];

  for (const task of tasks) {
    statusCounts[task.status] += 1;
    priorityCounts[task.priority] += 1;

    const overdue = isTaskOverdue(task, nowMs);
    if (overdue) overdueTasks += 1;

    if (currentUserId && task.assignedTo === currentUserId) {
      myAssignedTasks.push(task);
    }

    if (
      task.status !== "done" &&
      (overdue || task.priority === "urgent" || task.priority === "high")
    ) {
      watchlistTasks.push(task);
    }
  }

  watchlistTasks.sort((a, b) => {
    const aOverdue = isTaskOverdue(a, nowMs) ? 1 : 0;
    const bOverdue = isTaskOverdue(b, nowMs) ? 1 : 0;
    if (aOverdue !== bOverdue) return bOverdue - aOverdue;
    const order: Record<TaskPriority, number> = { urgent: 3, high: 2, medium: 1, low: 0 };
    return order[b.priority] - order[a.priority];
  });

  const activeProjects = projects.filter((p) => p.status === "active").length;
  const completedProjects = projects.filter((p) => p.status === "completed").length;
  const totalTasks = tasks.length;
  const doneTasks = statusCounts.done;
  const openTasks = totalTasks - doneTasks;
  const completionRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return {
    totalProjects: projects.length,
    activeProjects,
    completedProjects,
    totalTasks,
    openTasks,
    doneTasks,
    overdueTasks,
    completionRate,
    statusCounts,
    priorityCounts,
    myAssignedTasks,
    watchlistTasks,
  };
}

const TASK_STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  in_review: "bg-violet-50 text-violet-700 ring-violet-200",
  done: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

const TASK_PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "bg-slate-100 text-slate-600 ring-slate-200",
  medium: "bg-sky-50 text-sky-700 ring-sky-200",
  high: "bg-amber-50 text-amber-800 ring-amber-200",
  urgent: "bg-rose-50 text-rose-700 ring-rose-200",
};

const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  active: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  archived: "bg-slate-100 text-slate-600 ring-slate-200",
};

const ORG_STATUS_STYLES: Record<OrgStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  suspended: "bg-amber-50 text-amber-800 ring-amber-200",
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TASK_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TASK_PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${PROJECT_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function OrgStatusBadge({ status }: { status: OrgStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ORG_STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  accent = "indigo",
  icon,
  loading = false,
  footer,
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: "indigo" | "violet" | "emerald" | "amber" | "rose";
  icon: React.ReactNode;
  loading?: boolean;
  footer?: React.ReactNode;
}) {
  const accentMap: Record<NonNullable<typeof accent>, string> = {
    indigo: "bg-indigo-50 text-indigo-600 ring-indigo-100",
    violet: "bg-violet-50 text-violet-600 ring-violet-100",
    emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    amber: "bg-amber-50 text-amber-600 ring-amber-100",
    rose: "bg-rose-50 text-rose-600 ring-rose-100",
  };

  return (
    <div className="ws-card-lift rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm hover:border-indigo-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </p>
          {loading ? (
            <div className="mt-2 h-8 w-16 animate-pulse rounded-md bg-slate-200" />
          ) : (
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
              {value}
            </p>
          )}
          {hint && !loading && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${accentMap[accent]}`}
        >
          {icon}
        </div>
      </div>
      {footer && <div className="mt-3 border-t border-slate-100 pt-2.5">{footer}</div>}
    </div>
  );
}

export function CompletionProgressRing({
  percentage,
  done,
  total,
}: {
  percentage: number;
  done: number;
  total: number;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percentage));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
        <svg viewBox="0 0 84 84" className="h-24 w-24 -rotate-90" aria-hidden="true">
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            className="text-slate-100"
          />
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="text-indigo-600 transition-all duration-300"
          />
        </svg>
        <span className="absolute text-sm font-bold text-slate-900">{clamped}%</span>
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-900">Completion Rate</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {done} of {total} tasks marked done
        </p>
      </div>
    </div>
  );
}

export function TaskStatusBreakdown({
  statusCounts,
  total,
}: {
  statusCounts: Record<TaskStatus, number>;
  total: number;
}) {
  const segments: { key: TaskStatus; label: string; barClass: string; dotClass: string }[] = [
    { key: "done", label: "done", barClass: "bg-emerald-500", dotClass: "bg-emerald-500" },
    { key: "in_review", label: "in_review", barClass: "bg-violet-500", dotClass: "bg-violet-500" },
    { key: "in_progress", label: "in_progress", barClass: "bg-indigo-500", dotClass: "bg-indigo-500" },
    { key: "todo", label: "todo", barClass: "bg-slate-300", dotClass: "bg-slate-400" },
  ];

  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
        {total === 0 ? (
          <div className="h-full w-full bg-slate-100" />
        ) : (
          segments.map((seg) => {
            const count = statusCounts[seg.key];
            if (count === 0) return null;
            const widthPct = `${(count / total) * 100}%`;
            return (
              <div
                key={seg.key}
                style={{ width: widthPct }}
                className={`${seg.barClass} transition-all duration-300`}
                title={`${seg.label}: ${count}`}
              />
            );
          })
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
          >
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
              {seg.label}
            </span>
            <span className="font-semibold text-slate-900">{statusCounts[seg.key]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PriorityDistributionBars({
  priorityCounts,
  total,
}: {
  priorityCounts: Record<TaskPriority, number>;
  total: number;
}) {
  const rows: { key: TaskPriority; label: string; colorClass: string }[] = [
    { key: "urgent", label: "urgent", colorClass: "bg-rose-500" },
    { key: "high", label: "high", colorClass: "bg-amber-500" },
    { key: "medium", label: "medium", colorClass: "bg-indigo-500" },
    { key: "low", label: "low", colorClass: "bg-slate-400" },
  ];

  return (
    <div className="space-y-2.5">
      {rows.map((row) => {
        const count = priorityCounts[row.key];
        const widthPct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={row.key} className="flex items-center gap-3 text-xs">
            <span className="w-14 font-medium capitalize text-slate-600">{row.label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                style={{ width: `${widthPct}%` }}
                className={`h-full rounded-full ${row.colorClass} transition-all duration-300`}
              />
            </div>
            <span className="w-6 text-right font-semibold text-slate-900">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4">
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-16 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
