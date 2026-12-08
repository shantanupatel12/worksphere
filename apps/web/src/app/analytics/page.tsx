"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AnalyticsView,
  type AnalyticsViewState,
  INITIAL_ANALYTICS_VIEW_STATE,
  fetchAnalyticsViewState,
} from "@/components/AnalyticsView";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import type { AnalyticsSummary } from "@/types/api";

export default function AnalyticsPage() {
  const { activeOrg } = useAuth();
  const [state, setState] = useState<AnalyticsViewState>(INITIAL_ANALYTICS_VIEW_STATE);
  const requestIdRef = useRef(0);
  const previousSummaryRef = useRef<{ orgId: string; summary: AnalyticsSummary } | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!activeOrg) {
      previousSummaryRef.current = null;
      setState(INITIAL_ANALYTICS_VIEW_STATE);
      return;
    }

    const requestId = ++requestIdRef.current;
    const sameOrgSummary =
      previousSummaryRef.current?.orgId === activeOrg.id
        ? previousSummaryRef.current.summary
        : null;

    setState({
      summary: sameOrgSummary,
      loading: true,
      error: null,
    });

    const next = await fetchAnalyticsViewState(activeOrg.id, sameOrgSummary);
    if (requestIdRef.current !== requestId) {
      return;
    }

    if (next.summary) {
      previousSummaryRef.current = { orgId: activeOrg.id, summary: next.summary };
    }
    setState(next);
  }, [activeOrg]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <ProtectedRoute>
      <AppShell>
        {!activeOrg ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">Organization Analytics</h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              Select or create an organization workspace on your dashboard to view task analytics.
            </p>
            <Link
              href="/dashboard"
              className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Go to Dashboard
            </Link>
          </section>
        ) : (
          <AnalyticsView
            organizationName={activeOrg.name}
            summary={state.summary}
            loading={state.loading}
            error={state.error}
            onRetry={() => void loadAnalytics()}
          />
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
