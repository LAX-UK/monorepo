"use client";

import type { StaleEdit, StaleEditSave } from "@/lib/admin/stale-edit-types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

export type { StaleEdit, StaleEditSave };

/** This form's own fields: what the page now says they are, and what the form holds right now. */
export type StaleEditValues = {
  defaults: unknown;
  current?: (() => unknown) | undefined;
};

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(
    (k) =>
      Object.prototype.hasOwnProperty.call(b, k) &&
      deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

/**
 * The version of a record an edit form saves against. It sends the `updatedAt` the page loaded.
 * A newer one that arrives with the page is taken quietly only when this form's own fields did
 * not change underneath it (another section saved), or already match what the form holds (this
 * form's own save). If they differ, someone else changed them: the form is marked stale and keeps
 * the old token. After a refusal the form keeps the old one until Reload, so the next save cannot
 * overwrite changes the person has not seen. Reload refreshes the page and hands the fresh record
 * to `onReloaded`, which puts it into the form.
 */
export function useStaleEdit(
  loadedUpdatedAt: string | undefined,
  onReloaded: () => void,
  values?: StaleEditValues,
) {
  const router = useRouter();
  const token = useRef(loadedUpdatedAt);
  const reloading = useRef(false);
  const [stale, setStale] = useState<StaleEdit | null>(null);
  const onReloadedRef = useRef(onReloaded);
  onReloadedRef.current = onReloaded;
  const latest = useRef(loadedUpdatedAt);
  latest.current = loadedUpdatedAt;
  const valuesRef = useRef(values);
  valuesRef.current = values;
  // The field values the form was loaded, or last reset, with.
  const baseline = useRef(values?.defaults);

  useEffect(() => {
    if (loadedUpdatedAt === token.current) return;
    if (stale && !reloading.current) return;
    const v = valuesRef.current;
    if (!reloading.current && v && !deepEqual(v.defaults, baseline.current)) {
      const heldByForm = v.current ? deepEqual(v.defaults, v.current()) : false;
      if (!heldByForm) {
        // The record's fields for this form changed under it: not ours to adopt quietly.
        setStale({ currentUpdatedAt: loadedUpdatedAt });
        return;
      }
    }
    token.current = loadedUpdatedAt;
    baseline.current = v?.defaults;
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
      baseline.current = valuesRef.current?.defaults;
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
