"use client";

import React from "react";

export function slicePaginatedItems<T>(
  items: T[],
  pageSize: number
): { pageItems: T[]; hasNext: boolean } {
  return {
    pageItems: items.slice(0, pageSize),
    hasNext: items.length > pageSize,
  };
}

export function PaginationControls({
  page,
  hasNext,
  loading = false,
  onPageChange,
  ariaLabel = "Pagination",
}: {
  page: number;
  hasNext: boolean;
  loading?: boolean;
  onPageChange: (nextPage: number) => void;
  ariaLabel?: string;
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs"
    >
      <span className="font-medium text-slate-600">Page {page}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-sm transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={loading || !hasNext}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 shadow-sm transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
