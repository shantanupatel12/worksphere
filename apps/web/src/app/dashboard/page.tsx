"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import {
  CardSkeleton,
  CompletionProgressRing,
  KpiCard,
  PriorityDistributionBars,
  ProjectStatusBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
  TaskStatusBreakdown,
  computeWorkspaceMetrics,
  isTaskOverdue,
} from "@/components/DashboardVisuals";
import {
  PaginationControls,
  slicePaginatedItems,
} from "@/components/PaginationControls";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  formatApiErrorMessage,
  notificationsApi,
  organizationsApi,
  projectsApi,
  tasksApi,
} from "@/lib/api";
import {
  canManageOrgAndMembers,
  canProcessNotificationJobs,
  canViewActivityLogs,
  isReadOnlyRole,
} from "@/lib/permissions";
import { addMemberFormSchema, createOrgFormSchema } from "@/lib/validation";
import type {
  ActivityLog,
  Member,
  NotificationItem,
  OrgRole,
  Project,
  Task,
} from "@/types/api";

function ProjectsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M3 5.5A1.5 1.5 0 014.5 4h3.2l1.6 1.8h6.2A1.5 1.5 0 0117 7.3v7.2a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 013 14.5v-9z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MembersIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <circle cx="7.5" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M3 16c.5-2.5 2.4-3.8 4.5-3.8s4 1.3 4.5 3.8M13.5 9.5a2 2 0 100-4M17 15.5c-.3-1.7-1.4-2.8-3-3.1"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TasksIcon() {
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

function BellIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M10 3a4.5 4.5 0 00-4.5 4.5v2.6c0 .8-.3 1.6-.9 2.2L3.8 13h12.4l-.8-.7c-.6-.6-.9-1.4-.9-2.2V7.5A4.5 4.5 0 0010 3zm-1.8 12a1.8 1.8 0 003.6 0"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M10 3.2L2.8 16h14.4L10 3.2zM10 8v3.5M10 13.8h.01"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AuditIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
      <path
        d="M10 2.5L3.5 5.5v4.2c0 4 2.7 7.1 6.5 8 3.8-.9 6.5-4 6.5-8V5.5L10 2.5z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const DASHBOARD_FEED_PAGE_SIZE = 5;

export default function DashboardPage() {
  const { user, activeOrg, setActiveOrgId, refreshOrganizations } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifHasNext, setNotifHasNext] = useState(false);
  const [notifPageState, setNotifPageState] = useState<{ orgId: string; page: number }>({
    orgId: "",
    page: 1,
  });
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [activityHasNext, setActivityHasNext] = useState(false);
  const [activityPageState, setActivityPageState] = useState<{ orgId: string; page: number }>({
    orgId: "",
    page: 1,
  });
  const [loadingActivity, setLoadingActivity] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Create organization form
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);

  // Member management state (owner only)
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<OrgRole>("member");
  const [addingMember, setAddingMember] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState<string | null>(null);
  const [processingJobs, setProcessingJobs] = useState(false);

  const notifPage =
    activeOrg && notifPageState.orgId === activeOrg.id ? notifPageState.page : 1;
  const activityPage =
    activeOrg && activityPageState.orgId === activeOrg.id ? activityPageState.page : 1;

  const setNotifPage = useCallback(
    (nextPage: number) => {
      if (!activeOrg) return;
      setNotifPageState({ orgId: activeOrg.id, page: nextPage });
    },
    [activeOrg]
  );

  const setActivityPage = useCallback(
    (nextPage: number) => {
      if (!activeOrg) return;
      setActivityPageState({ orgId: activeOrg.id, page: nextPage });
    },
    [activeOrg]
  );

  useEffect(() => {
    setConfirmRemoveMemberId(null);
  }, [activeOrg?.id]);

  const loadWorkspaceData = useCallback(async () => {
    if (!activeOrg) return;
    setLoadingData(true);
    setError(null);
    try {
      const [projRes, taskRes, memRes] = await Promise.all([
        projectsApi.list(activeOrg.id),
        tasksApi.list(activeOrg.id),
        organizationsApi.listMembers(activeOrg.id),
      ]);
      setProjects(projRes.projects);
      setTasks(taskRes.tasks);
      setMembers(memRes.members);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to load dashboard data"));
    } finally {
      setLoadingData(false);
    }
  }, [activeOrg]);

  const loadNotifications = useCallback(async () => {
    if (!activeOrg) return;
    setLoadingNotifs(true);
    try {
      const notifRes = await notificationsApi.list(
        activeOrg.id,
        DASHBOARD_FEED_PAGE_SIZE + 1,
        (notifPage - 1) * DASHBOARD_FEED_PAGE_SIZE
      );
      const sliced = slicePaginatedItems(notifRes.notifications, DASHBOARD_FEED_PAGE_SIZE);
      setNotifications(sliced.pageItems);
      setNotifHasNext(sliced.hasNext);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to load notifications"));
    } finally {
      setLoadingNotifs(false);
    }
  }, [activeOrg, notifPage]);

  const loadActivity = useCallback(async () => {
    if (!activeOrg) return;
    if (!canViewActivityLogs(activeOrg.role)) {
      setActivityLogs([]);
      setActivityHasNext(false);
      return;
    }
    setLoadingActivity(true);
    try {
      const actRes = await organizationsApi.listActivity(
        activeOrg.id,
        DASHBOARD_FEED_PAGE_SIZE + 1,
        (activityPage - 1) * DASHBOARD_FEED_PAGE_SIZE
      );
      const sliced = slicePaginatedItems(actRes.activityLogs, DASHBOARD_FEED_PAGE_SIZE);
      setActivityLogs(sliced.pageItems);
      setActivityHasNext(sliced.hasNext);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to load activity logs"));
    } finally {
      setLoadingActivity(false);
    }
  }, [activeOrg, activityPage]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const metrics = useMemo(
    () => computeWorkspaceMetrics(projects, tasks, user?.id),
    [projects, tasks, user?.id]
  );

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);

    const parsed = createOrgFormSchema.safeParse({ name: orgName, slug: orgSlug });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid organization details");
      return;
    }

    setCreatingOrg(true);
    try {
      const res = await organizationsApi.create(parsed.data);
      await refreshOrganizations();
      setActiveOrgId(res.organization.id);
      setOrgName("");
      setOrgSlug("");
      setStatusMessage(`Created organization "${res.organization.name}".`);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to create organization"));
    } finally {
      setCreatingOrg(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);
    setStatusMessage(null);

    const parsed = addMemberFormSchema.safeParse({ email: memberEmail, role: memberRole });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid member details");
      return;
    }

    setAddingMember(true);
    try {
      await organizationsApi.addMember(activeOrg.id, parsed.data);
      setMemberEmail("");
      setMemberRole("member");
      setStatusMessage("Member added to organization.");
      await Promise.all([loadWorkspaceData(), loadActivity()]);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to add member"));
    } finally {
      setAddingMember(false);
    }
  }

  async function handleChangeMemberRole(member: Member, nextRole: OrgRole) {
    if (!activeOrg || member.role === nextRole) return;
    setBusyMemberId(member.id);
    setError(null);
    setStatusMessage(null);
    try {
      await organizationsApi.updateMemberRole(activeOrg.id, member.id, nextRole);
      setStatusMessage(`Updated ${member.fullName}'s role to ${nextRole}.`);
      if (member.userId === user?.id) {
        await refreshOrganizations();
      } else {
        await Promise.all([loadWorkspaceData(), loadActivity()]);
      }
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to update member role"));
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleRemoveMember(member: Member) {
    if (!activeOrg) return;
    setBusyMemberId(member.id);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await organizationsApi.removeMember(activeOrg.id, member.id);
      setConfirmRemoveMemberId(null);
      setStatusMessage(res.message);
      if (member.userId === user?.id) {
        await refreshOrganizations();
      } else {
        await Promise.all([loadWorkspaceData(), loadActivity()]);
      }
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to remove member"));
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleProcessJobs() {
    if (!activeOrg) return;
    setProcessingJobs(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await notificationsApi.processJobs(activeOrg.id);
      setStatusMessage(
        `Processed jobs: claimed ${res.result.claimed}, completed ${res.result.completed}, notifications created ${res.result.notificationsCreated}.`
      );
      await Promise.all([loadNotifications(), loadActivity()]);
    } catch (err) {
      setError(formatApiErrorMessage(err, "Failed to process notification jobs"));
    } finally {
      setProcessingJobs(false);
    }
  }

  const projectNames = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects]
  );

  function renderNotificationsCard() {
    if (!activeOrg) return null;
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
            <p className="text-xs text-slate-500">Idempotent workspace delivery feed</p>
          </div>
          {canProcessNotificationJobs(activeOrg.role) && (
            <button
              type="button"
              disabled={processingJobs}
              onClick={() => void handleProcessJobs()}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-all duration-150 hover:bg-indigo-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
            >
              {processingJobs ? "Processing..." : "Process Notification Jobs"}
            </button>
          )}
        </div>

        {loadingNotifs ? (
          <div className="mt-4">
            <CardSkeleton rows={3} />
          </div>
        ) : notifications.length === 0 ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
              {notifPage > 1 ? "No notifications on this page." : "No notifications delivered yet."}
            </div>
            {(notifPage > 1 || notifHasNext) && (
              <PaginationControls
                page={notifPage}
                hasNext={notifHasNext}
                loading={loadingNotifs}
                onPageChange={setNotifPage}
                ariaLabel="Notifications pagination"
              />
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <ul className="divide-y divide-slate-100 text-sm">
              {notifications.map((item) => (
                <li key={item.id} className="py-2.5">
                  <p className="font-medium text-slate-800">{item.message}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
            <PaginationControls
              page={notifPage}
              hasNext={notifHasNext}
              loading={loadingNotifs}
              onPageChange={setNotifPage}
              ariaLabel="Notifications pagination"
            />
          </div>
        )}
      </section>
    );
  }

  function renderActivityCard(title = "Activity Timeline") {
    if (!activeOrg) return null;
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">Tenant-scoped transactional audit trail</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            Page {activityPage}
          </span>
        </div>

        {!canViewActivityLogs(activeOrg.role) ? (
          <p className="mt-4 text-sm text-slate-500">
            Activity logs are visible to owner, project_manager, and auditor roles.
          </p>
        ) : loadingActivity ? (
          <div className="mt-4">
            <CardSkeleton rows={4} />
          </div>
        ) : activityLogs.length === 0 ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
              {activityPage > 1 ? "No activity events on this page." : "No activity recorded yet."}
            </div>
            {(activityPage > 1 || activityHasNext) && (
              <PaginationControls
                page={activityPage}
                hasNext={activityHasNext}
                loading={loadingActivity}
                onPageChange={setActivityPage}
                ariaLabel="Activity pagination"
              />
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <ul className="divide-y divide-slate-100 text-sm">
              {activityLogs.map((log) => (
                <li key={log.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                      {log.action}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">({log.entityType})</span>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
            <PaginationControls
              page={activityPage}
              hasNext={activityHasNext}
              loading={loadingActivity}
              onPageChange={setActivityPage}
              ariaLabel="Activity pagination"
            />
          </div>
        )}
      </section>
    );
  }

  function renderAnalyticsCard() {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Task & Delivery Overview</h2>
            <p className="text-xs text-slate-500">Status breakdown, priority mix & completion</p>
          </div>
          <Link
            href="/tasks"
            className="text-xs font-semibold text-indigo-600 transition-colors duration-150 hover:text-indigo-800"
          >
            Open board →
          </Link>
        </div>

        {loadingData ? (
          <div className="mt-4">
            <CardSkeleton rows={4} />
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <TaskStatusBreakdown statusCounts={metrics.statusCounts} total={metrics.totalTasks} />
            <div className="grid gap-5 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <CompletionProgressRing
                percentage={metrics.completionRate}
                done={metrics.doneTasks}
                total={metrics.totalTasks}
              />
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Tasks by Priority
                </p>
                <PriorityDistributionBars
                  priorityCounts={metrics.priorityCounts}
                  total={metrics.totalTasks}
                />
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  function renderMembersCard(allowAddMember: boolean) {
    return (
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Organization Members</h2>
            <p className="text-xs text-slate-500">Tenant membership & role roster</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {members.length}
          </span>
        </div>

        {loadingData ? (
          <div className="mt-4">
            <CardSkeleton rows={3} />
          </div>
        ) : members.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
            No organization members found.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {members.map((m) => {
              const canControlRow = allowAddMember && activeOrg && canManageOrgAndMembers(activeOrg.role);
              const isConfirming = confirmRemoveMemberId === m.id;
              const isBusy = busyMemberId === m.id;
              return (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{m.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{m.email}</p>
                  </div>
                  {canControlRow ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Role for ${m.fullName}`}
                        value={m.role}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleChangeMemberRole(m, e.target.value as OrgRole)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
                      >
                        <option value="owner">owner</option>
                        <option value="project_manager">project_manager</option>
                        <option value="member">member</option>
                        <option value="auditor">auditor</option>
                      </select>

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemoveMember(m)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors duration-150 hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60"
                          >
                            {isBusy ? "Removing..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRemoveMemberId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRemoveMemberId(m.id)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 transition-colors duration-150 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
                      {m.role}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {allowAddMember && activeOrg && canManageOrgAndMembers(activeOrg.role) && (
          <form
            onSubmit={(e) => void handleAddMember(e)}
            className="mt-4 border-t border-slate-200 pt-4"
          >
            <h3 className="text-sm font-semibold text-slate-800">Add Member</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="Existing user email"
                className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <select
                aria-label="Member role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as OrgRole)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="member">member</option>
                <option value="project_manager">project_manager</option>
                <option value="auditor">auditor</option>
                <option value="owner">owner</option>
              </select>
              <button
                type="submit"
                disabled={addingMember}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
              >
                {addingMember ? "Adding..." : "Add"}
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="ws-page-enter space-y-6">
          <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 p-6 text-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                  {activeOrg ? `Role view: ${activeOrg.role}` : "WorkSphere Workspace"}
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight">Company Dashboard</h1>
                <p className="mt-1 text-sm text-indigo-100">
                  {activeOrg
                    ? `Workspace: ${activeOrg.name} (${activeOrg.slug})`
                    : "Select or create an organization workspace."}
                </p>
              </div>
              {activeOrg && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
                    Role: {activeOrg.role}
                  </span>
                  {isReadOnlyRole(activeOrg.role) && (
                    <span className="rounded-full bg-amber-400/20 px-3 py-1 text-xs font-semibold text-amber-100 ring-1 ring-amber-200/40">
                      Read-only auditor
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {statusMessage}
            </div>
          )}

          {!activeOrg ? (
            <div className="grid gap-6 md:grid-cols-2">
              {user?.platformRole === "platform_admin" ? (
                <div className="ws-card-lift rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-white p-6 shadow-sm">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                    <AuditIcon />
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-slate-900">
                    Platform Governance Overview
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    You are signed in as <span className="font-semibold">platform_admin</span>.
                    Platform governance stays isolated from tenant memberships unless you create or
                    join an organization.
                  </p>
                  <Link
                    href="/platform"
                    className="mt-5 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Open Platform Admin →
                  </Link>
                </div>
              ) : (
                <div className="ws-card-lift rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <MembersIcon />
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-slate-900">
                    No Organization Membership
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    You do not belong to any organization yet. Ask an organization owner to add{" "}
                    <span className="font-semibold text-slate-800">{user?.email}</span>, or create
                    your own workspace.
                  </p>
                </div>
              )}

              <div className="ws-card-lift rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-900">Create Organization</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Launch a dedicated multi-tenant workspace as organization owner.
                </p>
                <form onSubmit={(e) => void handleCreateOrg(e)} className="mt-4 space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Organization name
                    </label>
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Acme Corp"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      URL slug
                    </label>
                    <input
                      type="text"
                      required
                      value={orgSlug}
                      onChange={(e) => setOrgSlug(e.target.value)}
                      placeholder="acme-corp"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingOrg}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
                  >
                    {creatingOrg ? "Creating..." : "Create organization"}
                  </button>
                </form>
              </div>
            </div>
          ) : activeOrg.role === "owner" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Projects"
                  value={metrics.totalProjects}
                  hint={`${metrics.activeProjects} active`}
                  accent="indigo"
                  loading={loadingData}
                  icon={<ProjectsIcon />}
                  footer={
                    <Link
                      href="/projects"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Manage projects →
                    </Link>
                  }
                />
                <KpiCard
                  label="Members"
                  value={members.length}
                  hint="Across 4 RBAC roles"
                  accent="violet"
                  loading={loadingData}
                  icon={<MembersIcon />}
                />
                <KpiCard
                  label="Tasks"
                  value={metrics.totalTasks}
                  hint={`${metrics.openTasks} open · ${metrics.overdueTasks} overdue`}
                  accent="emerald"
                  loading={loadingData}
                  icon={<TasksIcon />}
                  footer={
                    <Link
                      href="/tasks"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Open tasks →
                    </Link>
                  }
                />
                <KpiCard
                  label="My Notifications"
                  value={notifications.length}
                  hint="Delivered alerts"
                  accent="amber"
                  loading={loadingData}
                  icon={<BellIcon />}
                />
              </div>

              {renderAnalyticsCard()}

              <div className="grid gap-6 lg:grid-cols-2">
                {renderNotificationsCard()}
                {renderActivityCard()}
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {renderMembersCard(true)}
                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">
                    Create Another Organization
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Spin up an isolated sibling tenant workspace.
                  </p>
                  <form onSubmit={(e) => void handleCreateOrg(e)} className="mt-4 space-y-3">
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Organization name"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <input
                      type="text"
                      required
                      value={orgSlug}
                      onChange={(e) => setOrgSlug(e.target.value)}
                      placeholder="organization-slug"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="submit"
                      disabled={creatingOrg}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition-all duration-150 hover:bg-slate-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
                    >
                      {creatingOrg ? "Creating..." : "Create organization"}
                    </button>
                  </form>
                </section>
              </div>
            </>
          ) : activeOrg.role === "project_manager" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Active Projects"
                  value={metrics.activeProjects}
                  hint={`${metrics.totalProjects} total`}
                  accent="indigo"
                  loading={loadingData}
                  icon={<ProjectsIcon />}
                  footer={
                    <Link
                      href="/projects"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Manage delivery →
                    </Link>
                  }
                />
                <KpiCard
                  label="Open Tasks"
                  value={metrics.openTasks}
                  hint={`${metrics.doneTasks} completed`}
                  accent="violet"
                  loading={loadingData}
                  icon={<TasksIcon />}
                  footer={
                    <Link
                      href="/tasks"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Assign tasks →
                    </Link>
                  }
                />
                <KpiCard
                  label="Overdue Tasks"
                  value={metrics.overdueTasks}
                  hint="Past due & not done"
                  accent={metrics.overdueTasks > 0 ? "rose" : "emerald"}
                  loading={loadingData}
                  icon={<AlertIcon />}
                />
                <KpiCard
                  label="My Notifications"
                  value={notifications.length}
                  hint="Job delivery updates"
                  accent="amber"
                  loading={loadingData}
                  icon={<BellIcon />}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Overdue & High-Priority Watchlist
                      </h2>
                      <p className="text-xs text-slate-500">
                        Open tasks needing immediate attention
                      </p>
                    </div>
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                      {metrics.watchlistTasks.length}
                    </span>
                  </div>

                  {loadingData ? (
                    <div className="mt-4">
                      <CardSkeleton rows={4} />
                    </div>
                  ) : metrics.watchlistTasks.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
                      No overdue or high-priority open tasks. Delivery looks healthy.
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 text-sm">
                      {metrics.watchlistTasks.slice(0, 6).map((task) => {
                        const overdue = isTaskOverdue(task);
                        return (
                          <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900">{task.title}</p>
                              <p className="text-xs text-slate-500">
                                {projectNames.get(task.projectId) ?? "Project"} ·{" "}
                                {overdue
                                  ? "Overdue"
                                  : task.dueDate
                                    ? `Due ${new Date(task.dueDate).toLocaleDateString()}`
                                    : "No due date"}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {overdue && (
                                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                                  overdue
                                </span>
                              )}
                              <TaskPriorityBadge priority={task.priority} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {renderAnalyticsCard()}
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {renderNotificationsCard()}
                {renderActivityCard()}
              </div>
            </>
          ) : activeOrg.role === "auditor" ? (
            <>
              <div
                role="note"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                    <AuditIcon />
                  </span>
                  <div>
                    <p className="font-semibold">Read-Only Compliance & Audit Mode</p>
                    <p className="text-xs text-amber-800">
                      Auditor accounts can inspect activity logs, memberships, projects, and tasks
                      but cannot modify tenant data.
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                  auditor
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Projects Audited"
                  value={metrics.totalProjects}
                  hint={`${metrics.activeProjects} active · ${metrics.completedProjects} completed`}
                  accent="indigo"
                  loading={loadingData}
                  icon={<ProjectsIcon />}
                  footer={
                    <Link
                      href="/projects"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Inspect projects →
                    </Link>
                  }
                />
                <KpiCard
                  label="Tasks Tracked"
                  value={metrics.totalTasks}
                  hint={`${metrics.doneTasks} completed`}
                  accent="emerald"
                  loading={loadingData}
                  icon={<TasksIcon />}
                  footer={
                    <Link
                      href="/tasks"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Inspect tasks →
                    </Link>
                  }
                />
                <KpiCard
                  label="Activity Events"
                  value={activityLogs.length}
                  hint="Recent audit records"
                  accent="amber"
                  loading={loadingData}
                  icon={<AuditIcon />}
                />
                <KpiCard
                  label="Team Members"
                  value={members.length}
                  hint="Verified org memberships"
                  accent="violet"
                  loading={loadingData}
                  icon={<MembersIcon />}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {renderActivityCard("Compliance Activity Timeline")}
                {renderMembersCard(false)}
              </div>

              {renderAnalyticsCard()}
            </>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <KpiCard
                  label="My Assigned Tasks"
                  value={metrics.myAssignedTasks.length}
                  hint={`${metrics.myAssignedTasks.filter((t) => t.status !== "done").length} open`}
                  accent="indigo"
                  loading={loadingData}
                  icon={<TasksIcon />}
                  footer={
                    <Link
                      href="/tasks"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Update tasks →
                    </Link>
                  }
                />
                <KpiCard
                  label="Active Projects"
                  value={metrics.activeProjects}
                  hint={`${metrics.totalProjects} total in workspace`}
                  accent="violet"
                  loading={loadingData}
                  icon={<ProjectsIcon />}
                  footer={
                    <Link
                      href="/projects"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Browse projects →
                    </Link>
                  }
                />
                <KpiCard
                  label="My Notifications"
                  value={notifications.length}
                  hint="Assignment alerts"
                  accent="emerald"
                  loading={loadingData}
                  icon={<BellIcon />}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">My Assigned Tasks</h2>
                      <p className="text-xs text-slate-500">Tasks directly assigned to you</p>
                    </div>
                    <Link
                      href="/tasks"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      Open all →
                    </Link>
                  </div>

                  {loadingData ? (
                    <div className="mt-4">
                      <CardSkeleton rows={4} />
                    </div>
                  ) : metrics.myAssignedTasks.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
                      No tasks are currently assigned to you.
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 text-sm">
                      {metrics.myAssignedTasks.map((task) => (
                        <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{task.title}</p>
                            <p className="text-xs text-slate-500">
                              {projectNames.get(task.projectId) ?? "Project"} · v{task.version}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <TaskStatusBadge status={task.status} />
                            <TaskPriorityBadge priority={task.priority} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {renderNotificationsCard()}
              </div>

              <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Active Projects Summary
                    </h2>
                    <p className="text-xs text-slate-500">Workspace projects</p>
                  </div>
                  <Link
                    href="/projects"
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    View all →
                  </Link>
                </div>

                {loadingData ? (
                  <div className="mt-4">
                    <CardSkeleton rows={3} />
                  </div>
                ) : projects.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
                    No projects created in this workspace yet.
                  </div>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {projects.slice(0, 6).map((project) => (
                      <div
                        key={project.id}
                        className="ws-card-lift rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900">{project.name}</p>
                          <ProjectStatusBadge status={project.status} />
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                          {project.description || "No description"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
