"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ApiError, projectsApi } from "@/lib/api";
import { canManageProjects } from "@/lib/permissions";
import { createProjectFormSchema } from "@/lib/validation";
import type { Project, ProjectStatus } from "@/types/api";

export default function ProjectsPage() {
  const { activeOrg } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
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
      const res = await projectsApi.list(
        activeOrg.id,
        statusFilter ? statusFilter : undefined
      );
      setProjects(res.projects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, [activeOrg, statusFilter]);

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
      await loadProjects();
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
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Projects</h1>
              <p className="mt-1 text-sm text-slate-600">
                {activeOrg
                  ? `${activeOrg.name} — role: ${activeOrg.role}`
                  : "Select or create an organization on the Dashboard first."}
              </p>
            </div>
            {activeOrg && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                Status:
                <select
                  aria-label="Filter projects by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | "")}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="">All</option>
                  <option value="active">active</option>
                  <option value="completed">completed</option>
                  <option value="archived">archived</option>
                </select>
              </label>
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
              {canManage && (
                <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900">Create Project</h2>
                  <form onSubmit={(e) => void handleCreate(e)} className="mt-3 grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Project name"
                      className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short description"
                      className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={creating}
                      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {creating ? "Creating..." : "Create project"}
                    </button>
                  </form>
                </section>
              )}

              {loading ? (
                <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
                  Loading projects...
                </div>
              ) : projects.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
                  No projects found for this filter.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {projects.map((project) => (
                    <div
                      key={project.id}
                      className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      {editingId === project.id ? (
                        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
                          <input
                            type="text"
                            required
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                          />
                          <input
                            type="text"
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                          />
                          <select
                            aria-label="Project status"
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="active">active</option>
                            <option value="completed">completed</option>
                            <option value="archived">archived</option>
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={saving}
                              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                            >
                              {saving ? "Saving..." : "Save"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-semibold text-slate-900">{project.name}</h3>
                            <p className="mt-1 text-sm text-slate-600">
                              {project.description || "No description"}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                              {project.status}
                            </span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => startEdit(project)}
                                className="text-xs font-medium text-slate-700 underline"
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
              )}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
