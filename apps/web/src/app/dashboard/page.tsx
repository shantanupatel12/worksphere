"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  ApiError,
  notificationsApi,
  organizationsApi,
  projectsApi,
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
} from "@/types/api";

export default function DashboardPage() {
  const { user, activeOrg, setActiveOrgId, refreshOrganizations } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Create organization form
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);

  // Add member form (owner only)
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<OrgRole>("member");
  const [addingMember, setAddingMember] = useState(false);
  const [processingJobs, setProcessingJobs] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    if (!activeOrg) return;
    setLoadingData(true);
    setError(null);
    try {
      const [projRes, memRes, notifRes, actRes] = await Promise.all([
        projectsApi.list(activeOrg.id),
        organizationsApi.listMembers(activeOrg.id),
        notificationsApi.list(activeOrg.id),
        canViewActivityLogs(activeOrg.role)
          ? organizationsApi.listActivity(activeOrg.id)
          : Promise.resolve({ activityLogs: [] }),
      ]);
      setProjects(projRes.projects);
      setMembers(memRes.members);
      setNotifications(notifRes.notifications);
      setActivityLogs(actRes.activityLogs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard data");
    } finally {
      setLoadingData(false);
    }
  }, [activeOrg]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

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
      setError(err instanceof ApiError ? err.message : "Failed to create organization");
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
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add member");
    } finally {
      setAddingMember(false);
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
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to process notification jobs");
    } finally {
      setProcessingJobs(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Company Dashboard</h1>
              <p className="mt-1 text-sm text-slate-600">
                {activeOrg
                  ? `Workspace: ${activeOrg.name} (${activeOrg.slug})`
                  : "Select or create an organization workspace."}
              </p>
            </div>
            {activeOrg && (
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
                  Role: {activeOrg.role}
                </span>
                {isReadOnlyRole(activeOrg.role) && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                    Read-only auditor
                  </span>
                )}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {statusMessage}
            </div>
          )}

          {!activeOrg ? (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-900">
                  No Organization Membership
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  You do not belong to any organization yet. Ask an organization owner to add{" "}
                  <span className="font-medium">{user?.email}</span>, or create your own organization.
                </p>
                {user?.platformRole === "platform_admin" && (
                  <p className="mt-3 text-sm text-indigo-700">
                    You have <span className="font-semibold">platform_admin</span> access.{" "}
                    <Link href="/platform" className="underline">
                      Open Platform Admin Overview
                    </Link>
                    .
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-900">Create Organization</h2>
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
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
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
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingOrg}
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {creatingOrg ? "Creating..." : "Create organization"}
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-medium uppercase text-slate-500">Projects</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {loadingData ? "..." : projects.length}
                  </p>
                  <Link href="/projects" className="mt-2 inline-block text-xs font-medium text-slate-700 underline">
                    View projects →
                  </Link>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-medium uppercase text-slate-500">Members</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {loadingData ? "..." : members.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-medium uppercase text-slate-500">My Notifications</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {loadingData ? "..." : notifications.length}
                  </p>
                  <Link href="/tasks" className="mt-2 inline-block text-xs font-medium text-slate-700 underline">
                    Open tasks →
                  </Link>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
                    {canProcessNotificationJobs(activeOrg.role) && (
                      <button
                        type="button"
                        disabled={processingJobs}
                        onClick={() => void handleProcessJobs()}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                      >
                        {processingJobs ? "Processing..." : "Process Notification Jobs"}
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">No notifications yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100 text-sm">
                      {notifications.map((item) => (
                        <li key={item.id} className="py-2">
                          <p className="font-medium text-slate-800">{item.message}</p>
                          <p className="text-xs text-slate-500">
                            {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">Activity Timeline</h2>
                  {!canViewActivityLogs(activeOrg.role) ? (
                    <p className="mt-3 text-sm text-slate-500">
                      Activity logs are visible to owner, project_manager, and auditor roles.
                    </p>
                  ) : activityLogs.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100 text-sm">
                      {activityLogs.map((log) => (
                        <li key={log.id} className="py-2">
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {log.action}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">
                            ({log.entityType})
                          </span>
                          <p className="text-xs text-slate-500">
                            {new Date(log.createdAt).toLocaleString()}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">
                    Organization Members
                  </h2>
                  <ul className="mt-3 divide-y divide-slate-100 text-sm">
                    {members.map((m) => (
                      <li key={m.id} className="flex items-center justify-between py-2">
                        <div>
                          <p className="font-medium text-slate-900">{m.fullName}</p>
                          <p className="text-xs text-slate-500">{m.email}</p>
                        </div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {m.role}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {canManageOrgAndMembers(activeOrg.role) && (
                    <form
                      onSubmit={(e) => void handleAddMember(e)}
                      className="mt-4 border-t border-slate-200 pt-4"
                    >
                      <h3 className="text-sm font-medium text-slate-800">Add Member</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <input
                          type="email"
                          required
                          value={memberEmail}
                          onChange={(e) => setMemberEmail(e.target.value)}
                          placeholder="Existing user email"
                          className="min-w-[180px] flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                        />
                        <select
                          aria-label="Member role"
                          value={memberRole}
                          onChange={(e) => setMemberRole(e.target.value as OrgRole)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="member">member</option>
                          <option value="project_manager">project_manager</option>
                          <option value="auditor">auditor</option>
                          <option value="owner">owner</option>
                        </select>
                        <button
                          type="submit"
                          disabled={addingMember}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {addingMember ? "Adding..." : "Add"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">
                    Create Another Organization
                  </h2>
                  <form onSubmit={(e) => void handleCreateOrg(e)} className="mt-3 space-y-3">
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Organization name"
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={orgSlug}
                      onChange={(e) => setOrgSlug(e.target.value)}
                      placeholder="organization-slug"
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
                    />
                    <button
                      type="submit"
                      disabled={creatingOrg}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                    >
                      {creatingOrg ? "Creating..." : "Create organization"}
                    </button>
                  </form>
                </section>
              </div>
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
