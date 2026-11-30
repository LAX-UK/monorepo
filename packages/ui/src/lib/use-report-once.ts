"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `report` once per error, for a route's `error.tsx`. The latest callback is read when the
 * error changes, so a caller's inline arrow does not re-run the report on every render, and the
 * last error reported is kept, so each error is reported once even when an effect runs twice
 * (React's development double run). A new error is reported again.
 */
export function useReportOnce<E extends Error>(
  error: E,
  report: ((error: E) => void) | undefined,
): void {
  const reportRef = useRef(report);
  const reportedRef = useRef<E | null>(null);
  useEffect(() => {
    reportRef.current = report;
  });
  useEffect(() => {
    if (reportedRef.current === error) return;
    reportedRef.current = error;
    reportRef.current?.(error);
  }, [error]);
}
