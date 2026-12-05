"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ApiError, platformApi } from "@/lib/api";
import type { OrgStatus, PlatformOrganizationSummary } from "@/types/api";

export default function PlatformAdminPage() {
  const [organizations, setOrganizations] = useState<PlatformOrganizationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await platformApi.listOrganizations();
      setOrganizations(res.organizations);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load platform organizations"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);

  async function handleStatusToggle(org: PlatformOrganizationSummary) {
    const nextStatus: OrgStatus = org.status === "active" ? "suspended" : "active";
    setUpdatingId(org.id);
    setError(null);
    try {
      const res = await platformApi.updateOrganizationStatus(org.id, nextStatus);
      setOrganizations((prev) =>
        prev.map((item) =>
          item.id === org.id ? { ...item, status: res.organization.status } : item
        )
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update organization status"
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <ProtectedRoute requirePlatformAdmin>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Platform Administration
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Tenant organization overview. Platform admin privileges remain separate from organization memberships.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadOrganizations()}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Refresh
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              Loading organizations...
            </div>
          ) : organizations.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              No organizations registered yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Slug</th>
                    <th className="px-4 py-3">Members</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {organizations.map((org) => (
                    <tr key={org.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{org.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {org.slug}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{org.memberCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            org.status === "active"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {org.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(org.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={updatingId === org.id}
                          onClick={() => void handleStatusToggle(org)}
                          className={`rounded-md px-3 py-1 text-xs font-medium disabled:opacity-60 ${
                            org.status === "active"
                              ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              : "border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                          }`}
                        >
                          {updatingId === org.id
                            ? "Updating..."
                            : org.status === "active"
                              ? "Suspend"
                              : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
