"use client";

import { defaultClockStore, useClockTick } from "@auction/ui/clock";
import type { LotQuickLookVM } from "./types";

/** Re-read at least this often, so a "today" or "tomorrow" in the time row never goes stale. */
const MAX_STALE_MS = 60 * 60 * 1000;

/**
 * The quick look's clock: the shared, server-aligned time, as of the last moment the lot changes
 * state (it opens, it closes) or an hour passed. Upcoming, Live and Ended follow it while the
 * quick look stays open; the countdown leaves read the same clock themselves, so this does not
 * tick every second.
 */
export function useQuickLookNow(vm: Pick<LotQuickLookVM, "startTime" | "endTime"> | undefined) {
  const moments = [vm?.startTime, vm?.endTime].map((iso) => (iso ? Date.parse(iso) : Number.NaN));
  const tick = useClockTick(
    (now) => {
      let wait = MAX_STALE_MS;
      for (const moment of moments) {
        if (Number.isFinite(moment) && moment > now) wait = Math.min(wait, moment - now + 1);
      }
      return wait;
    },
    { key: moments.join("|") },
  );
  return new Date(tick ?? defaultClockStore().now());
}
