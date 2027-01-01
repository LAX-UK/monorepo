"use client";

import * as React from "react";
import type { StaffCommand, StaffCommandSearch } from "./types.js";

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 180;

/**
 * ⌘K's live record search: waits for typing to pause, ignores answers to a query that has
 * since changed, and says when the search itself failed so it can be run again.
 */
export function useRecordSearch(search: StaffCommandSearch | undefined, query: string) {
  const [results, setResults] = React.useState<readonly StaffCommand[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  // A new object for every new query, and for every retry of the same one.
  const request = React.useMemo(() => ({ query: query.trim(), attempt }), [query, attempt]);

  React.useEffect(() => {
    setFailed(false);
    if (!search || request.query.length < MIN_QUERY_LENGTH) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      search(request.query)
        .then((found) => {
          if (cancelled) return;
          // The app already matched these (on an email, say, that the row does not show), so
          // the query is a keyword of each: the palette's own filter must not hide them.
          setResults(
            found.map((command) => ({
              ...command,
              keywords: [...(command.keywords ?? []), request.query],
            })),
          );
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setFailed(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, request]);

  const retry = React.useCallback(() => setAttempt((current) => current + 1), []);
  return { results, loading, failed, retry };
}
