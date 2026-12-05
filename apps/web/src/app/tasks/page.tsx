"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  ApiError,
  extractVersionConflict,
  organizationsApi,
  projectsApi,
  tasksApi,
} from "@/lib/api";
import { canCreateOrAssignTasks, canEditTaskFields } from "@/lib/permissions";
import { createTaskFormSchema } from "@/lib/validation";
import type {
  Member,
  Project,
  Task,
  TaskPriority,
  TaskStatus,
} from "@/types/api";

export default function TasksPage() {
  const { activeOrg } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [filterProjectId, setFilterProjectId] = useState("");
  const [filterStatus, setFilterStatus] = useState<TaskStatus | "">("");
  const [filterPriority, setFilterPriority] = useState<TaskPriority | "">("");

  // Create form
  const [newProjectId, setNewProjectId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newAssignedTo, setNewAssignedTo] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit + 409 VERSION_CONFLICT recovery state
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("todo");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editAssignedTo, setEditAssignedTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [reloadingConflict, setReloadingConflict] = useState(false);
  const [conflictInfo, setConflictInfo] = useState<{
    attemptedVersion: number;
    currentVersion: number | null;
    message: string;
  } | null>(null);

  const canCreateAssign = canCreateOrAssignTasks(activeOrg?.role);
  const canEdit = canEditTaskFields(activeOrg?.role);

  const loadTasksData = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    setError(null);
    try {
      const [projRes, memRes, taskRes] = await Promise.all([
        projectsApi.list(activeOrg.id),
        organizationsApi.listMembers(activeOrg.id),
        tasksApi.list(activeOrg.id, {
          projectId: filterProjectId || undefined,
          status: filterStatus || undefined,
          priority: filterPriority || undefined,
        }),
      ]);
      setProjects(projRes.projects);
      setMembers(memRes.members);
      setTasks(taskRes.tasks);
      if (!newProjectId && projRes.projects[0]) {
        setNewProjectId(projRes.projects[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [activeOrg, filterProjectId, filterStatus, filterPriority, newProjectId]);

  useEffect(() => {
    void loadTasksData();
  }, [loadTasksData]);

  function openEditor(task: Task) {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDescription(task.description);
    setEditStatus(task.status);
    setEditPriority(task.priority);
    setEditAssignedTo(task.assignedTo ?? "");
    setConflictInfo(null);
    setError(null);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);

    const parsed = createTaskFormSchema.safeParse({
      projectId: newProjectId,
      title: newTitle,
      description: newDescription,
      status: "todo",
      priority: newPriority,
      assignedTo: newAssignedTo ? newAssignedTo : null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid task data");
      return;
    }

    setCreating(true);
    try {
      await tasksApi.create(activeOrg.id, parsed.data);
      setNewTitle("");
      setNewDescription("");
      setNewPriority("medium");
      setNewAssignedTo("");
      await loadTasksData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create task");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg || !editingTask) return;
    setSaving(true);
    setError(null);
    setConflictInfo(null);

    try {
      const payload: Parameters<typeof tasksApi.update>[2] = {
        version: editingTask.version,
        title: editTitle,
        description: editDescription,
        status: editStatus,
        priority: editPriority,
      };
      if (canCreateAssign) {
        payload.assignedTo = editAssignedTo ? editAssignedTo : null;
      }

      const res = await tasksApi.update(activeOrg.id, editingTask.id, payload);
      setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
      setEditingTask(null);
    } catch (err) {
      const conflict = extractVersionConflict(err);
      if (conflict.isConflict) {
        setConflictInfo({
          attemptedVersion: editingTask.version,
          currentVersion: conflict.currentVersion,
          message: conflict.message,
        });
      } else {
        setError(err instanceof ApiError ? err.message : "Failed to update task");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleReloadLatestTask() {
    if (!activeOrg || !editingTask) return;
    setReloadingConflict(true);
    setError(null);
    try {
      const res = await tasksApi.getOne(activeOrg.id, editingTask.id);
      const latest = res.task;
      setTasks((prev) => prev.map((t) => (t.id === latest.id ? latest : t)));
      setEditingTask(latest);
      setEditTitle(latest.title);
      setEditDescription(latest.description);
      setEditStatus(latest.status);
      setEditPriority(latest.priority);
      setEditAssignedTo(latest.assignedTo ?? "");
      setConflictInfo(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reload latest task");
    } finally {
      setReloadingConflict(false);
    }
  }

  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const memberEmails = new Map(members.map((m) => [m.userId, `${m.fullName} (${m.email})`]));

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Tasks</h1>
              <p className="mt-1 text-sm text-slate-600">
                {activeOrg
                  ? `${activeOrg.name} — optimistic concurrency protected (HTTP 409)`
                  : "Select or create an organization on the Dashboard first."}
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {!activeOrg ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              No active organization.{" "}
              <Link href="/dashboard" className="font-medium text-slate-900 underline">
                Go to Dashboard
              </Link>
              .
            </div>
          ) : (
            <>
              {canCreateAssign && (
                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">Create Task</h2>
                  {projects.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-600">
                      Create a project on the{" "}
                      <Link href="/projects" className="font-medium underline">
                        Projects page
                      </Link>{" "}
                      first.
                    </p>
                  ) : (
                    <form
                      onSubmit={(e) => void handleCreateTask(e)}
                      className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                    >
                      <select
                        aria-label="Project"
                        value={newProjectId}
                        onChange={(e) => setNewProjectId(e.target.value)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Task title"
                        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        value={newDescription}
                        onChange={(e) => setNewDescription(e.target.value)}
                        placeholder="Description"
                        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                      />
                      <select
                        aria-label="Task priority"
                        value={newPriority}
                        onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="low">Priority: low</option>
                        <option value="medium">Priority: medium</option>
                        <option value="high">Priority: high</option>
                        <option value="urgent">Priority: urgent</option>
                      </select>
                      <select
                        aria-label="Assignee"
                        value={newAssignedTo}
                        onChange={(e) => setNewAssignedTo(e.target.value)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Unassigned</option>
                        {members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.fullName} ({m.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={creating}
                        className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {creating ? "Creating..." : "Create task"}
                      </button>
                    </form>
                  )}
                </section>
              )}

              {editingTask && (
                <section className="rounded-lg border border-slate-300 bg-white p-5 shadow-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      Edit Task{" "}
                      <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        v{editingTask.version}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditingTask(null)}
                      className="text-xs font-medium text-slate-600 underline"
                    >
                      Close
                    </button>
                  </div>

                  {conflictInfo && (
                    <div
                      role="alert"
                      className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
                    >
                      <p className="font-semibold">
                        Version Conflict (HTTP 409 VERSION_CONFLICT)
                      </p>
                      <p className="mt-1">
                        {conflictInfo.message} (attempted{" "}
                        <span className="font-mono">v{conflictInfo.attemptedVersion}</span>
                        {conflictInfo.currentVersion !== null
                          ? `, server version is v${conflictInfo.currentVersion}`
                          : ""}
                        ). Your draft was not overwritten automatically.
                      </p>
                      <button
                        type="button"
                        disabled={reloadingConflict}
                        onClick={() => void handleReloadLatestTask()}
                        className="mt-3 rounded-md bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
                      >
                        {reloadingConflict ? "Reloading..." : "Reload Latest Task"}
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSaveTask(e)}
                    className="mt-4 grid gap-3 sm:grid-cols-2"
                  >
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Description
                      </label>
                      <input
                        type="text"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Status
                      </label>
                      <select
                        aria-label="Edit task status"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      >
                        <option value="todo">todo</option>
                        <option value="in_progress">in_progress</option>
                        <option value="in_review">in_review</option>
                        <option value="done">done</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Priority
                      </label>
                      <select
                        aria-label="Edit task priority"
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      >
                        <option value="low">low</option>
                        <option value="medium">medium</option>
                        <option value="high">high</option>
                        <option value="urgent">urgent</option>
                      </select>
                    </div>

                    {canCreateAssign && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700">
                          Assignee
                        </label>
                        <select
                          aria-label="Edit task assignee"
                          value={editAssignedTo}
                          onChange={(e) => setEditAssignedTo(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        >
                          <option value="">Unassigned</option>
                          {members.map((m) => (
                            <option key={m.userId} value={m.userId}>
                              {m.fullName} ({m.role})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex gap-2 sm:col-span-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {saving ? "Saving..." : `Save changes (v${editingTask.version})`}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-3 pb-4">
                  <select
                    aria-label="Filter by project"
                    value={filterProjectId}
                    onChange={(e) => setFilterProjectId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">All projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by status"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value as TaskStatus | "")}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">All statuses</option>
                    <option value="todo">todo</option>
                    <option value="in_progress">in_progress</option>
                    <option value="in_review">in_review</option>
                    <option value="done">done</option>
                  </select>
                  <select
                    aria-label="Filter by priority"
                    value={filterPriority}
                    onChange={(e) => setFilterPriority(e.target.value as TaskPriority | "")}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">All priorities</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                    <option value="urgent">urgent</option>
                  </select>
                </div>

                {loading ? (
                  <p className="py-4 text-sm text-slate-600">Loading tasks...</p>
                ) : tasks.length === 0 ? (
                  <p className="py-4 text-sm text-slate-600">No tasks match these filters.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Task</th>
                          <th className="px-3 py-2">Project</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Priority</th>
                          <th className="px-3 py-2">Assignee</th>
                          <th className="px-3 py-2">Version</th>
                          {canEdit && <th className="px-3 py-2 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {tasks.map((task) => (
                          <tr key={task.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-slate-900">{task.title}</p>
                              {task.description && (
                                <p className="text-xs text-slate-500">{task.description}</p>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-600">
                              {projectNames.get(task.projectId) ?? task.projectId}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
                                {task.status}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-700">
                              {task.priority}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-600">
                              {task.assignedTo
                                ? (memberEmails.get(task.assignedTo) ?? task.assignedTo)
                                : "Unassigned"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-slate-700">
                              v{task.version}
                            </td>
                            {canEdit && (
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => openEditor(task)}
                                  className="text-xs font-medium text-slate-800 underline"
                                >
                                  Edit
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
