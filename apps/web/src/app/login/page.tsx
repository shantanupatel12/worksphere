"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { loginFormSchema } from "@/lib/validation";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.platformRole === "platform_admin" ? "/platform" : "/dashboard");
    }
  }, [loading, user, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your login details");
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(parsed.data.email, parsed.data.password);
      router.replace(
        loggedInUser.platformRole === "platform_admin" ? "/platform" : "/dashboard"
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/50 to-violet-50/70 px-4 py-12">
      <div className="ws-page-enter grid w-full max-w-4xl items-center gap-8 lg:grid-cols-2">
        <div className="ws-hero-perspective hidden lg:block">
          <div className="ws-hero-tilt rounded-2xl border border-indigo-200/70 bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-8 text-white shadow-xl">
            <div className="ws-hero-layer space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-indigo-100">
                WorkSphere SaaS
              </div>
              <h2 className="text-2xl font-bold leading-snug tracking-tight">
                Multi-tenant delivery built for clarity and data integrity.
              </h2>
              <p className="text-sm leading-relaxed text-indigo-100">
                Strict organization isolation, server-enforced RBAC, HTTP 409 optimistic locking,
                and idempotent notification delivery in one cohesive workspace.
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
                  <p className="font-semibold text-white">Tenant Isolation</p>
                  <p className="mt-0.5 text-indigo-100">Composite FK + RBAC</p>
                </div>
                <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
                  <p className="font-semibold text-white">Conflict Safe</p>
                  <p className="mt-0.5 text-indigo-100">Versioned tasks (409)</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="w-full rounded-2xl border border-slate-200/90 bg-white p-6 shadow-md sm:p-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white shadow-sm">
              W
            </span>
            <span className="text-sm font-semibold text-indigo-600">WorkSphere</span>
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            Sign in to WorkSphere
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Multi-tenant project management and workflow platform
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-colors duration-150 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                placeholder="you@company.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm transition-colors duration-150 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Need an account?{" "}
            <Link href="/register" className="font-semibold text-indigo-600 hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
