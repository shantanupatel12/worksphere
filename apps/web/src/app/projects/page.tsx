"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { CardSkeleton, ProjectStatusBadge } from "@/components/DashboardVisuals";
import {
  PaginationControls,
  slicePaginatedItems,
} from "@/components/PaginationControls";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ApiError, projectsApi } from "@/lib/api";
import { canManageProjects } from "@/lib/permissions";
import { createProjectFormSchema } from "@/lib/validation";
import type { Project, ProjectStatus } from "@/types/api";

const PROJECTS_PAGE_SIZE = 10;

export default function ProjectsPage() {
  const { activeOrg } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
  const filterKey = `${activeOrg?.id ?? ""}|${statusFilter}`;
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

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<ProjectStatus>("active");
  const [saving, setSaving] = useState(false);

  const canManage = canManageProjects(activeOrg?.role);

  const loadProjects = useCallback(async () => {
    if (!activeOrg) return;
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.list(activeOrg.id, {
        status: statusFilter ? statusFilter : undefined,
        limit: PROJECTS_PAGE_SIZE + 1,
        offset: (page - 1) * PROJECTS_PAGE_SIZE,
      });
      const sliced = slicePaginatedItems(res.projects, PROJECTS_PAGE_SIZE);
      setProjects(sliced.pageItems);
      setHasNextPage(sliced.hasNext);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, [activeOrg, statusFilter, page]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);

    const parsed = createProjectFormSchema.safeParse({ name, description });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid project data");
      return;
    }

    setCreating(true);
    try {
      await projectsApi.create(activeOrg.id, parsed.data);
      setName("");
      setDescription("");
      if (page !== 1) {
        setPage(1);
      } else {
        await loadProjects();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(project: Project) {
    setEditingId(project.id);
    setEditName(project.name);
    setEditDescription(project.description);
    setEditStatus(project.status);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg || !editingId) return;
    setSaving(true);
    setError(null);
    try {
      await projectsApi.update(activeOrg.id, editingId, {
        name: editName,
        description: editDescription,
        status: editStatus,
      });
      setEditingId(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update project");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="ws-page-enter space-y-6">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Projects</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {activeOrg
                    ? `${activeOrg.name} — role: ${activeOrg.role}`
                    : "Select or create an organization on the Dashboard first."}
                </p>
              </div>
              {activeOrg && (
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  Status:
                  <select
                    aria-label="Filter projects by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | "")}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">All</option>
                    <option value="active">active</option>
                    <option value="completed">completed</option>
                    <option value="archived">archived</option>
                  </select>
                </label>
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
              {canManage && (
                <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">Create Project</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Organize deliverables within {activeOrg.name}.
                  </p>
                  <form onSubmit={(e) => void handleCreate(e)} className="mt-4 grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Project name"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short description"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="submit"
                      disabled={creating}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
                    >
                      {creating ? "Creating..." : "Create project"}
                    </button>
                  </form>
                </section>
              )}

              {loading ? (
                <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
                  <CardSkeleton rows={4} />
                </div>
              ) : projects.length === 0 ? (
                <div className="space-y-4 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                  <p>
                    {page > 1 ? "No projects on this page." : "No projects found for this filter."}
                  </p>
                  {(page > 1 || hasNextPage) && (
                    <PaginationControls
                      page={page}
                      hasNext={hasNextPage}
                      loading={loading}
                      onPageChange={setPage}
                      ariaLabel="Projects pagination"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    {projects.map((project) => (
                      <div
                        key={project.id}
                        className="ws-card-lift rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm hover:border-indigo-200 hover:shadow-md"
                      >
                        {editingId === project.id ? (
                          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
                            <input
                              type="text"
                              required
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                            <select
                              aria-label="Project status"
                              value={editStatus}
                              onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                            >
                              <option value="active">active</option>
                              <option value="completed">completed</option>
                              <option value="archived">archived</option>
                            </select>
                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={saving}
                                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-indigo-700"
                              >
                                {saving ? "Saving..." : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="font-semibold text-slate-900">{project.name}</h3>
                              <p className="mt-1 text-sm text-slate-600">
                                {project.description || "No description"}
                              </p>
                              <p className="mt-3 text-xs text-slate-400">
                                Created {new Date(project.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-2">
                              <ProjectStatusBadge status={project.status} />
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => startEdit(project)}
                                  className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-600 transition-colors duration-150 hover:bg-indigo-50 hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                >
                                  Edit
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-slate-200/90 bg-white px-5 pb-3 pt-1 shadow-sm">
                    <PaginationControls
                      page={page}
                      hasNext={hasNextPage}
                      loading={loading}
                      onPageChange={setPage}
                      ariaLabel="Projects pagination"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
