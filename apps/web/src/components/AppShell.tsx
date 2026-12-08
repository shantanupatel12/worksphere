"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useEffect, useMemo, useState } from "react";
import {
  type EffectiveViewRole,
  type SidebarNavItem,
  getEffectiveViewRole,
  getSidebarNavItems,
} from "@/lib/permissions";
import { useAuth } from "./AuthProvider";

const ROLE_LABELS: Record<EffectiveViewRole, string> = {
  platform_admin: "Platform Admin",
  owner: "Owner",
  project_manager: "Project Manager",
  member: "Member",
  auditor: "Auditor (Read-only)",
};

const ROLE_BADGE_STYLES: Record<EffectiveViewRole, string> = {
  platform_admin: "bg-indigo-100 text-indigo-800 ring-indigo-200",
  owner: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  project_manager: "bg-sky-50 text-sky-700 ring-sky-200",
  member: "bg-slate-100 text-slate-700 ring-slate-200",
  auditor: "bg-amber-50 text-amber-800 ring-amber-200",
};

function NavIcon({ href }: { href: SidebarNavItem["href"] }) {
  if (href === "/platform") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
        <path
          d="M10 2.5L3.5 5.5v4.2c0 4 2.7 7.1 6.5 8 3.8-.9 6.5-4 6.5-8V5.5L10 2.5z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (href === "/projects") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
        <path
          d="M3 5.5A1.5 1.5 0 014.5 4h3.2l1.6 1.8h6.2A1.5 1.5 0 0117 7.3v7.2a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 013 14.5v-9z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (href === "/tasks") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
        <path
          d="M4.5 5.5l1.5 1.5 3-3M4.5 10.5l1.5 1.5 3-3M4.5 15.5l1.5 1.5 3-3M11.5 5.5h5M11.5 10.5h5M11.5 15.5h5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (href === "/analytics") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
        <path
          d="M4 16V10M9 16V5M14 16V8M2.5 16.5h15"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
      <rect x="3" y="3" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="11" y="3" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="3" y="11" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="11" y="11" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function getInitials(fullName?: string, email?: string): string {
  const source = (fullName || email || "WS").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, organizations, activeOrg, setActiveOrgId, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const effectiveRole = getEffectiveViewRole({
    platformRole: user?.platformRole,
    orgRole: activeOrg?.role,
  });

  const navItems = useMemo(
    () =>
      getSidebarNavItems({
        platformRole: user?.platformRole,
        orgRole: activeOrg?.role,
      }),
    [user?.platformRole, activeOrg?.role]
  );

  const groupedSections = useMemo(() => {
    const groups: { section: string; items: SidebarNavItem[] }[] = [];
    for (const item of navItems) {
      const existing = groups.find((g) => g.section === item.section);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.push({ section: item.section, items: [item] });
      }
    }
    return groups;
  }, [navItems]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  const brandHref =
    user?.platformRole === "platform_admin" && !activeOrg ? "/platform" : "/dashboard";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-200 lg:hidden"
        />
      )}

      <aside
        id="sidebar-navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-slate-200/90 bg-white transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-5">
          <Link
            href={brandHref}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white shadow-sm">
              W
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">
              WorkSphere
            </span>
          </Link>

          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
              <path
                d="M5 5l10 10M15 5L5 15"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {groupedSections.map((group) => (
            <div key={group.section}>
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.section}
              </p>
              <ul className="space-y-1.5">
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <li key={item.href}>
                      <div
                        className={`rounded-xl border transition-colors duration-150 ${
                          active
                            ? "border-indigo-200 bg-indigo-50/80"
                            : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 px-3 pt-2">
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={`flex flex-1 items-center gap-2.5 rounded-md py-0.5 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                              active
                                ? "text-indigo-700"
                                : "text-slate-700 hover:text-slate-900"
                            }`}
                          >
                            <NavIcon href={item.href} />
                            <span>{item.label}</span>
                          </Link>
                          {item.readOnly && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              Read-only
                            </span>
                          )}
                        </div>
                        <p className="px-3 pb-2 pl-9 text-xs text-slate-500">
                          {item.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200/80 p-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Active view</span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ROLE_BADGE_STYLES[effectiveRole]}`}
              >
                {ROLE_LABELS[effectiveRole]}
              </span>
            </div>
            {activeOrg ? (
              <p className="mt-1.5 truncate text-xs font-medium text-slate-800">
                {activeOrg.name}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">No workspace selected</p>
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                aria-controls="sidebar-navigation"
                onClick={() => setMobileOpen(true)}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5">
                  <path
                    d="M3 5h14M3 10h14M3 15h14"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </button>

              {organizations.length > 0 && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span className="hidden sm:inline">Organization:</span>
                  <select
                    aria-label="Active organization"
                    value={activeOrg?.id ?? ""}
                    onChange={(e) => setActiveOrgId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 shadow-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    {organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name} ({org.role})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${ROLE_BADGE_STYLES[effectiveRole]}`}
              >
                {ROLE_LABELS[effectiveRole]}
              </span>

              {user && (
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                    {getInitials(user.fullName, user.email)}
                  </span>
                  <div className="hidden text-left sm:block">
                    <p className="text-xs font-semibold leading-tight text-slate-900">
                      {user.fullName}
                    </p>
                    <p className="text-[11px] leading-tight text-slate-500">{user.email}</p>
                  </div>
                  {user.platformRole === "platform_admin" && effectiveRole !== "platform_admin" && (
                    <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                      platform_admin
                    </span>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
