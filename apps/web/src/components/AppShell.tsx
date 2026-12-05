"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React from "react";
import { useAuth } from "./AuthProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, organizations, activeOrg, setActiveOrgId, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    ...(user?.platformRole === "platform_admin"
      ? [{ href: "/platform", label: "Platform Admin" }]
      : []),
    { href: "/dashboard", label: "Dashboard" },
    { href: "/projects", label: "Projects" },
    { href: "/tasks", label: "Tasks" },
  ];

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href={user?.platformRole === "platform_admin" ? "/platform" : "/dashboard"}
              className="text-lg font-bold tracking-tight text-slate-900"
            >
              WorkSphere
            </Link>
            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {organizations.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <span className="hidden sm:inline">Organization:</span>
                <select
                  aria-label="Active organization"
                  value={activeOrg?.id ?? ""}
                  onChange={(e) => setActiveOrgId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.role})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {user && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="hidden md:inline">{user.email}</span>
                {user.platformRole === "platform_admin" && (
                  <span className="rounded bg-indigo-100 px-2 py-0.5 font-medium text-indigo-800">
                    platform_admin
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
