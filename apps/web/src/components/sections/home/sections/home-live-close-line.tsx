"use client";

import { SaleCloseLineView } from "@/components/marketing/sale-close-line-view";
import type { SaleCloseView } from "@/lib/time/sale-close";
import { Suspense, lazy } from "react";

/**
 * The close line keeps itself current, which the page does not need to start: the server draws
 * its words, and the code that ticks them loads after the first paint. Until it arrives, and on a
 * client navigation before it has, the same line is drawn from the server's words, so nothing
 * blanks or moves when the clock takes over.
 */
function StaticCloseLine({ close }: { close: SaleCloseView }) {
  return (
    <SaleCloseLineView
      text={close.text}
      icon={close.icon}
      urgent={close.tone && close.tone !== "calm" ? { tone: close.tone } : null}
    />
  );
}

// If the code cannot be fetched (offline, a stale deploy), the page keeps the server's line.
const TickingCloseLine = lazy(() =>
  import("@/components/marketing/sale-close-line")
    .then((m) => ({ default: m.SaleCloseLine }))
    .catch(() => ({ default: StaticCloseLine })),
);

/** A live card's close line, by the one close-line rule, ticking once its code has loaded. */
export function HomeLiveCloseLine({ close }: { close: SaleCloseView }) {
  return (
    <Suspense fallback={<StaticCloseLine close={close} />}>
      <TickingCloseLine close={close} />
    </Suspense>
  );
}
