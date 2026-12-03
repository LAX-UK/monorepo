"use client";

import { browserApiBase, browserFetch, getBrowserHc } from "@/lib/data/http/hc-browser";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useWatchlistStore } from "./watchlist-store-context";

export type UseWatchlistToggleArgs = {
  lotId: string;
  /** The lot's saved state as the page read it; the visit's own answer wins once there is one. */
  initialWatching: boolean;
  isAuthenticated: boolean;
  loginNextPath: string;
};

export type UseWatchlistToggleResult = {
  watching: boolean;
  busy: boolean;
  error: string | null;
  /** Polite live-region copy after a successful toggle (cleared on next interaction). */
  announce: string | null;
  toggle: () => Promise<void>;
  loginHref: string;
};

/**
 * Client-side watchlist add/remove with optimistic UI and rollback on failure. The lot's state is
 * the visit's (`WatchlistStoreProvider`), so every control for the lot (card heart, quick look,
 * lot page) shows and changes the same answer; the error and the announcement stay with the
 * control the viewer used.
 */
export function useWatchlistToggle({
  lotId,
  initialWatching,
  isAuthenticated,
  loginNextPath,
}: UseWatchlistToggleArgs): UseWatchlistToggleResult {
  const store = useWatchlistStore();
  const readEntry = useCallback(() => store.get(lotId), [store, lotId]);
  const entry = useSyncExternalStore(store.subscribe, readEntry, readEntry);
  const watching = entry?.watching ?? initialWatching;
  const busy = entry?.busy ?? false;
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState<string | null>(null);

  const loginHref = `/login?next=${encodeURIComponent(loginNextPath)}`;

  const toggle = useCallback(async () => {
    if (!isAuthenticated || busy) return;
    setError(null);
    setAnnounce(null);
    const before = store.get(lotId);
    const prev = watching;
    store.set(lotId, { watching: !prev, busy: true });
    try {
      if (prev) {
        const res = await browserFetch(
          `${browserApiBase()}/users/me/watchlist/${encodeURIComponent(lotId)}`,
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("remove_failed");
        setAnnounce("Stopped watching");
      } else {
        const client = getBrowserHc();
        const res = await client.users.me.watchlist.$post({
          json: { lotId },
        });
        if (!res.ok) throw new Error("add_failed");
        const { trackAddToWishlist } = await import("@/lib/analytics/events");
        trackAddToWishlist(lotId);
        setAnnounce("Now watching");
      }
      store.set(lotId, { watching: !prev, busy: false });
    } catch {
      // Every control for the lot goes back to what it showed before the attempt.
      store.set(lotId, before);
      setError("We couldn’t change Watching for this lot. Try again.");
    }
  }, [store, lotId, busy, isAuthenticated, watching]);

  return { watching, busy, error, announce, toggle, loginHref };
}
