"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

export type StaleEdit = { currentUpdatedAt?: string | undefined };

/**
 * The version of a record an edit form saves against. It sends the `updatedAt` the page loaded.
 * A newer one that arrives with the page (this form's own save, another section's) is taken
 * quietly; after a refusal the form keeps the old one until Reload, so the next save cannot
 * overwrite changes the person has not seen. Reload refreshes the page and hands the fresh record
 * to `onReloaded`, which puts it into the form.
 */
export function useStaleEdit(loadedUpdatedAt: string | undefined, onReloaded: () => void) {
  const router = useRouter();
  const token = useRef(loadedUpdatedAt);
  const reloading = useRef(false);
  const [stale, setStale] = useState<StaleEdit | null>(null);
  const onReloadedRef = useRef(onReloaded);
  onReloadedRef.current = onReloaded;
  const latest = useRef(loadedUpdatedAt);
  latest.current = loadedUpdatedAt;

  useEffect(() => {
    if (loadedUpdatedAt === token.current) return;
    if (stale && !reloading.current) return;
    token.current = loadedUpdatedAt;
    if (reloading.current) {
      reloading.current = false;
      setStale(null);
      onReloadedRef.current();
    }
  }, [loadedUpdatedAt, stale]);

  const reload = useCallback(() => {
    // The page may already hold the newer record (another section saved it): take it now.
    if (latest.current !== token.current) {
      token.current = latest.current;
      setStale(null);
      onReloadedRef.current();
      return;
    }
    reloading.current = true;
    router.refresh();
  }, [router]);

  return {
    /** The token to send with the save; undefined where the page did not load one. */
    expectedUpdatedAt: () => token.current,
    stale,
    markStale: setStale,
    clearStale: () => setStale(null),
    reload,
  };
}
