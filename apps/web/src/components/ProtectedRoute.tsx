"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect } from "react";
import { useAuth } from "./AuthProvider";

export function ProtectedRoute({
  children,
  requirePlatformAdmin = false,
}: {
  children: React.ReactNode;
  requirePlatformAdmin?: boolean;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-sm">
          Loading WorkSphere session...
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (requirePlatformAdmin && user.platformRole !== "platform_admin") {
    return (
      <div className="mx-auto max-w-lg p-8">
        <div className="rounded-lg border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-red-700">Access Denied</h1>
          <p className="mt-2 text-sm text-slate-600">
            Platform Administrator privileges are required to view this page.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
