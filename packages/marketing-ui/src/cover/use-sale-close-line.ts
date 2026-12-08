"use client";

import {
  type SaleCloseLine,
  type SaleCloseSpec,
  saleCloseLineAt,
  saleCloseWakeMs,
} from "@auction/domain";
import { useClockTick } from "@auction/ui/clock";

/**
 * A sale's close line, kept current with the shared clock by the one domain rule. `null` on the
 * server and for the first client render: print the text the server drew then, so hydration
 * matches. `dateText` is that server text for a date, which this side does not format again.
 * The hook wakes only when the words can next change: each minute, each second in the final
 * hour, and never once the line is final.
 */
export function useSaleCloseLine(spec: SaleCloseSpec, dateText: string): SaleCloseLine | null {
  const now = useClockTick((nowMs) => saleCloseWakeMs(spec, nowMs), {
    key: `${spec.firstCloseAt}|${spec.deliveryMode}|${spec.inRoomNow}|${spec.external}`,
  });
  return now === null ? null : saleCloseLineAt(spec, now, dateText);
}
