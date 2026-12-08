"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import {
  CardSkeleton,
  TaskPriorityBadge,
  TaskStatusBadge,
  isTaskOverdue,
} from "@/components/DashboardVisuals";
import {
  PaginationControls,
  slicePaginatedItems,
} from "@/components/PaginationControls";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  ApiError,
  extractVersionConflict,
  organizationsApi,
  projectsApi,
  tasksApi,
} from "@/lib/api";
import { canCreateOrAssignTasks, canEditTaskFields } from "@/lib/permissions";
import {
  createTaskFormSchema,
  toDateInputValue,
  toUtcDueDateIso,
} from "@/lib/validation";
import type {
  Member,
  Project,
  Task,
  TaskComment,
  TaskPriority,
  TaskStatus,
} from "@/types/api";

const TASKS_PAGE_SIZE = 10;

export default function TasksPage() {
  const { user, activeOrg } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & pagination
  const [filterProjectId, setFilterProjectId] = useState("");
  const [filterStatus, setFilterStatus] = useState<TaskStatus | "">("");
  const [filterPriority, setFilterPriority] = useState<TaskPriority | "">("");
  const filterKey = `${activeOrg?.id ?? ""}|${filterProjectId}|${filterStatus}|${filterPriority}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: "",
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;

  const setPage = useCallback(
    (nextPage: number) => {
      setPageState({ key: filterKey, page: nextPage });
    },
    [filterKey]
  );

  // Create form
  const [newProjectId, setNewProjectId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newAssignedTo, setNewAssignedTo] = useState("");
  const [newDueDate, setNewDueDate] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit + 409 VERSION_CONFLICT recovery state
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("todo");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editAssignedTo, setEditAssignedTo] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [reloadingConflict, setReloadingConflict] = useState(false);
  const [conflictInfo, setConflictInfo] = useState<{
    attemptedVersion: number;
    currentVersion: number | null;
    message: string;
  } | null>(null);

  // Comments panel state
  const [commentTask, setCommentTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newCommentBody, setNewCommentBody] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentBody, setEditCommentBody] = useState("");
  const [busyCommentId, setBusyCommentId] = useState<string | null>(null);

  useEffect(() => {
    setCommentTask(null);
    setComments([]);
    setEditingCommentId(null);
  }, [activeOrg?.id]);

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
          limit: TASKS_PAGE_SIZE + 1,
          offset: (page - 1) * TASKS_PAGE_SIZE,
        }),
      ]);
      const sliced = slicePaginatedItems(taskRes.tasks, TASKS_PAGE_SIZE);
      setProjects(projRes.projects);
      setMembers(memRes.members);
      setTasks(sliced.pageItems);
      setHasNextPage(sliced.hasNext);
      setNewProjectId((prev) =>
        prev && projRes.projects.some((p) => p.id === prev)
          ? prev
          : (projRes.projects[0]?.id ?? "")
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [activeOrg, filterProjectId, filterStatus, filterPriority, page]);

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
    setEditDueDate(toDateInputValue(task.dueDate));
    setConflictInfo(null);
    setError(null);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);

    let dueDateIso: string | null = null;
    try {
      dueDateIso = toUtcDueDateIso(newDueDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid due date");
      return;
    }

    const parsed = createTaskFormSchema.safeParse({
      projectId: newProjectId,
      title: newTitle,
      description: newDescription,
      status: "todo",
      priority: newPriority,
      assignedTo: newAssignedTo ? newAssignedTo : null,
      dueDate: dueDateIso,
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
      setNewDueDate("");
      if (page !== 1) {
        setPage(1);
      } else {
        await loadTasksData();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create task");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg || !editingTask) return;
    setError(null);
    setConflictInfo(null);

    let dueDateIso: string | null = null;
    try {
      dueDateIso = toUtcDueDateIso(editDueDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid due date");
      return;
    }

    setSaving(true);
    try {
      const payload: Parameters<typeof tasksApi.update>[2] = {
        version: editingTask.version,
        title: editTitle,
        description: editDescription,
        status: editStatus,
        priority: editPriority,
        dueDate: dueDateIso,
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
      setEditDueDate(toDateInputValue(latest.dueDate));
      setConflictInfo(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reload latest task");
    } finally {
      setReloadingConflict(false);
    }
  }

  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const memberEmails = new Map(members.map((m) => [m.userId, `${m.fullName} (${m.email})`]));

  async function openComments(task: Task) {
    if (!activeOrg) return;
    setCommentTask(task);
    setComments([]);
    setEditingCommentId(null);
    setNewCommentBody("");
    setLoadingComments(true);
    setError(null);
    try {
      const res = await tasksApi.listComments(activeOrg.id, task.id);
      setComments(res.comments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load comments");
    } finally {
      setLoadingComments(false);
    }
  }

  async function handleCreateComment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg || !commentTask) return;
    const trimmed = newCommentBody.trim();
    if (!trimmed) return;
    setSubmittingComment(true);
    setError(null);
    try {
      const res = await tasksApi.createComment(activeOrg.id, commentTask.id, trimmed);
      setComments((prev) => [...prev, res.comment]);
      setNewCommentBody("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add comment");
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleSaveCommentEdit(commentId: string) {
    if (!activeOrg || !commentTask) return;
    const trimmed = editCommentBody.trim();
    if (!trimmed) return;
    setBusyCommentId(commentId);
    setError(null);
    try {
      const res = await tasksApi.updateComment(
        activeOrg.id,
        commentTask.id,
        commentId,
        trimmed
      );
      setComments((prev) => prev.map((c) => (c.id === commentId ? res.comment : c)));
      setEditingCommentId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update comment");
    } finally {
      setBusyCommentId(null);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!activeOrg || !commentTask) return;
    setBusyCommentId(commentId);
    setError(null);
    try {
      await tasksApi.deleteComment(activeOrg.id, commentTask.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      if (editingCommentId === commentId) {
        setEditingCommentId(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete comment");
    } finally {
      setBusyCommentId(null);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="ws-page-enter space-y-6">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Tasks</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {activeOrg
                    ? `${activeOrg.name} — optimistic concurrency protected (HTTP 409)`
                    : "Select or create an organization on the Dashboard first."}
                </p>
              </div>
              {activeOrg && (
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                  {tasks.length} tasks loaded
                </span>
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

          {!activeOrg ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
              No active organization.{" "}
              <Link href="/dashboard" className="font-semibold text-indigo-600 underline">
                Go to Dashboard
              </Link>
              .
            </div>
          ) : (
            <>
              {canCreateAssign && (
                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">Create Task</h2>
                  {projects.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-600">
                      Create a project on the{" "}
                      <Link href="/projects" className="font-semibold text-indigo-600 underline">
                        Projects page
                      </Link>{" "}
                      first.
                    </p>
                  ) : (
                    <form
                      onSubmit={(e) => void handleCreateTask(e)}
                      className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                    >
                      <select
                        aria-label="Project"
                        value={newProjectId}
                        onChange={(e) => setNewProjectId(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <input
                        type="text"
                        value={newDescription}
                        onChange={(e) => setNewDescription(e.target.value)}
                        placeholder="Description"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <select
                        aria-label="Task priority"
                        value={newPriority}
                        onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Unassigned</option>
                        {members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.fullName} ({m.role})
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        aria-label="Due date"
                        value={newDueDate}
                        onChange={(e) => setNewDueDate(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <button
                        type="submit"
                        disabled={creating}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 sm:col-span-2 lg:col-span-3"
                      >
                        {creating ? "Creating..." : "Create task"}
                      </button>
                    </form>
                  )}
                </section>
              )}

              {editingTask && (
                <section className="rounded-xl border border-indigo-200 bg-white p-5 shadow-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      Edit Task{" "}
                      <span className="ml-2 rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                        v{editingTask.version}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditingTask(null)}
                      className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Close
                    </button>
                  </div>

                  {conflictInfo && (
                    <div
                      role="alert"
                      className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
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
                        className="mt-3 rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-amber-800 disabled:opacity-60"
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
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="low">low</option>
                        <option value="medium">medium</option>
                        <option value="high">high</option>
                        <option value="urgent">urgent</option>
                      </select>
                    </div>

                    {canCreateAssign && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Assignee
                        </label>
                        <select
                          aria-label="Edit task assignee"
                          value={editAssignedTo}
                          onChange={(e) => setEditAssignedTo(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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

                    <div className={canCreateAssign ? "" : "sm:col-span-2"}>
                      <label className="block text-xs font-medium text-slate-700">
                        Due date
                      </label>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          type="date"
                          aria-label="Due date"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        />
                        {editDueDate && (
                          <button
                            type="button"
                            onClick={() => setEditDueDate("")}
                            className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2 sm:col-span-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60"
                      >
                        {saving ? "Saving..." : `Save changes (v${editingTask.version})`}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center gap-3 pb-4">
                  <select
                    aria-label="Filter by project"
                    value={filterProjectId}
                    onChange={(e) => setFilterProjectId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">All priorities</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                    <option value="urgent">urgent</option>
                  </select>
                </div>

                {loading ? (
                  <CardSkeleton rows={4} />
                ) : tasks.length === 0 ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-sm text-slate-600">
                      {page > 1 ? "No tasks on this page." : "No tasks match these filters."}
                    </div>
                    {(page > 1 || hasNextPage) && (
                      <PaginationControls
                        page={page}
                        hasNext={hasNextPage}
                        loading={loading}
                        onPageChange={setPage}
                        ariaLabel="Tasks pagination"
                      />
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                        <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-3 py-2.5">Task</th>
                            <th className="px-3 py-2.5">Project</th>
                            <th className="px-3 py-2.5">Status</th>
                            <th className="px-3 py-2.5">Priority</th>
                            <th className="px-3 py-2.5">Assignee</th>
                            <th className="px-3 py-2.5">Due</th>
                            <th className="px-3 py-2.5">Version</th>
                            <th className="px-3 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tasks.map((task) => {
                            const overdue = isTaskOverdue(task);
                            return (
                              <tr
                                key={task.id}
                                className="transition-colors duration-150 hover:bg-slate-50/80"
                              >
                                <td className="px-3 py-3">
                                  <p className="font-medium text-slate-900">{task.title}</p>
                                  {task.description && (
                                    <p className="text-xs text-slate-500">{task.description}</p>
                                  )}
                                </td>
                                <td className="px-3 py-3 text-xs text-slate-600">
                                  {projectNames.get(task.projectId) ?? task.projectId}
                                </td>
                                <td className="px-3 py-3">
                                  <TaskStatusBadge status={task.status} />
                                </td>
                                <td className="px-3 py-3">
                                  <TaskPriorityBadge priority={task.priority} />
                                </td>
                                <td className="px-3 py-3 text-xs text-slate-600">
                                  {task.assignedTo
                                    ? (memberEmails.get(task.assignedTo) ?? task.assignedTo)
                                    : "Unassigned"}
                                </td>
                                <td className="px-3 py-3 text-xs">
                                  {task.dueDate ? (
                                    overdue ? (
                                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                                        {new Date(task.dueDate).toLocaleDateString()} · Overdue
                                      </span>
                                    ) : (
                                      <span className="text-slate-600">
                                        {new Date(task.dueDate).toLocaleDateString()}
                                      </span>
                                    )
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-700">
                                  v{task.version}
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void openComments(task)}
                                      className="rounded-md px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                    >
                                      Comments
                                    </button>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => openEditor(task)}
                                        className="rounded-md px-2.5 py-1 text-xs font-semibold text-indigo-600 transition-colors duration-150 hover:bg-indigo-50 hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                      >
                                        Edit
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <PaginationControls
                      page={page}
                      hasNext={hasNextPage}
                      loading={loading}
                      onPageChange={setPage}
                      ariaLabel="Tasks pagination"
                    />
                  </div>
                )}
              </section>

              {commentTask && (
                <section
                  aria-label="Task comments"
                  className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Comments — {commentTask.title}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {canEdit
                          ? "Authors can edit or delete their own comments."
                          : "Read-only auditor view."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCommentTask(null)}
                      className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Close comments
                    </button>
                  </div>

                  {loadingComments ? (
                    <div className="mt-4">
                      <CardSkeleton rows={3} />
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-sm text-slate-500">
                      No comments on this task yet.
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 text-sm">
                      {comments.map((comment) => {
                        const isAuthor =
                          canEdit &&
                          Boolean(comment.authorUserId) &&
                          comment.authorUserId === user?.id;
                        const isEditing = editingCommentId === comment.id;
                        const isBusy = busyCommentId === comment.id;

                        return (
                          <li key={comment.id} className="py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs text-slate-600">
                                <span className="font-semibold text-slate-900">
                                  {comment.authorFullName ?? "Removed user"}
                                </span>
                                {comment.authorEmail && (
                                  <span className="ml-1.5 text-slate-400">
                                    ({comment.authorEmail})
                                  </span>
                                )}
                                <span className="ml-2 text-slate-400">
                                  {new Date(comment.createdAt).toLocaleString()}
                                </span>
                              </div>
                              {isAuthor && !isEditing && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setEditingCommentId(comment.id);
                                      setEditCommentBody(comment.body);
                                    }}
                                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                                  >
                                    Edit comment
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteComment(comment.id)}
                                    className="text-xs font-semibold text-rose-600 hover:text-rose-800"
                                  >
                                    {isBusy ? "Deleting..." : "Delete comment"}
                                  </button>
                                </div>
                              )}
                            </div>

                            {isEditing ? (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  aria-label="Edit comment body"
                                  value={editCommentBody}
                                  onChange={(e) => setEditCommentBody(e.target.value)}
                                  className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveCommentEdit(comment.id)}
                                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                >
                                  Save comment
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setEditingCommentId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <p className="mt-1 whitespace-pre-wrap text-slate-800">
                                {comment.body}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {canEdit && (
                    <form
                      onSubmit={(e) => void handleCreateComment(e)}
                      className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4"
                    >
                      <input
                        type="text"
                        required
                        aria-label="New comment"
                        value={newCommentBody}
                        onChange={(e) => setNewCommentBody(e.target.value)}
                        placeholder="Write a comment..."
                        className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <button
                        type="submit"
                        disabled={submittingComment}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60"
                      >
                        {submittingComment ? "Posting..." : "Post comment"}
                      </button>
                    </form>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
