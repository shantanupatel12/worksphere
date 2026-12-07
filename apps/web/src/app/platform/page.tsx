"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { CardSkeleton, KpiCard, OrgStatusBadge } from "@/components/DashboardVisuals";
import {
  PaginationControls,
  slicePaginatedItems,
} from "@/components/PaginationControls";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ApiError, platformApi } from "@/lib/api";
import type { OrgStatus, PlatformOrganizationSummary } from "@/types/api";

const PLATFORM_PAGE_SIZE = 10;

export default function PlatformAdminPage() {
  const [organizations, setOrganizations] = useState<PlatformOrganizationSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await platformApi.listOrganizations(
        PLATFORM_PAGE_SIZE + 1,
        (page - 1) * PLATFORM_PAGE_SIZE
      );
      const sliced = slicePaginatedItems(res.organizations, PLATFORM_PAGE_SIZE);
      setOrganizations(sliced.pageItems);
      setHasNextPage(sliced.hasNext);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load platform organizations"
      );
    } finally {
      setLoading(false);
    }
  }, [page]);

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

  const stats = useMemo(() => {
    const active = organizations.filter((o) => o.status === "active").length;
    const suspended = organizations.filter((o) => o.status === "suspended").length;
    const totalMembers = organizations.reduce((acc, o) => acc + o.memberCount, 0);
    return { total: organizations.length, active, suspended, totalMembers };
  }, [organizations]);

  return (
    <ProtectedRoute requirePlatformAdmin>
      <AppShell>
        <div className="ws-page-enter space-y-6">
          <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                  System Governance
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight">
                  Platform Administration
                </h1>
                <p className="mt-1 text-sm text-indigo-100">
                  Tenant organization overview. Platform admin privileges remain separate from
                  organization memberships.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOrganizations()}
                className="rounded-lg border border-white/30 bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white backdrop-blur transition-all duration-150 hover:bg-white/25 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Tenants"
              value={stats.total}
              accent="indigo"
              loading={loading}
              icon={
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <path
                    d="M3 16h14M4 16V6l6-3 6 3v10"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              }
            />
            <KpiCard
              label="Active Orgs"
              value={stats.active}
              accent="emerald"
              loading={loading}
              icon={
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <path
                    d="M4.5 10.5l3.5 3.5 7.5-7.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              }
            />
            <KpiCard
              label="Suspended Orgs"
              value={stats.suspended}
              accent="amber"
              loading={loading}
              icon={
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M7 10h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              }
            />
            <KpiCard
              label="Total Memberships"
              value={stats.totalMembers}
              accent="violet"
              loading={loading}
              icon={
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <circle cx="8" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M3.5 16c.5-2.5 2.3-3.8 4.5-3.8s4 1.3 4.5 3.8"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm">
              <CardSkeleton rows={4} />
            </div>
          ) : organizations.length === 0 ? (
            <div className="space-y-4 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              <p>
                {page > 1
                  ? "No organizations on this page."
                  : "No organizations registered yet."}
              </p>
              {(page > 1 || hasNextPage) && (
                <PaginationControls
                  page={page}
                  hasNext={hasNextPage}
                  loading={loading}
                  onPageChange={setPage}
                  ariaLabel="Platform organizations pagination"
                />
              )}
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-slate-200/90 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Organization</th>
                      <th className="px-4 py-3">Slug</th>
                      <th className="px-4 py-3">Members</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {organizations.map((org) => (
                      <tr
                        key={org.id}
                        className="transition-colors duration-150 hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-medium text-slate-900">{org.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{org.slug}</td>
                        <td className="px-4 py-3 text-slate-700">{org.memberCount}</td>
                        <td className="px-4 py-3">
                          <OrgStatusBadge status={org.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {new Date(org.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={updatingId === org.id}
                            onClick={() => void handleStatusToggle(org)}
                            className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 ${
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
              <div className="px-4 pb-3">
                <PaginationControls
                  page={page}
                  hasNext={hasNextPage}
                  loading={loading}
                  onPageChange={setPage}
                  ariaLabel="Platform organizations pagination"
                />
              </div>
            </div>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
