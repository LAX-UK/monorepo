"use client";

import { useCountdownTick } from "@/lib/time/use-clock";
import * as React from "react";
import { type LiveStatusInput, liveStatus } from "./live-strip-status";

const NowContext = React.createContext<number | null>(null);

/**
 * The strip's one clock (H25). It listens to the shared, server-aligned clock once for every row
 * and wakes only when some row's words change: each second in the final hour, each minute above
 * it. The shared clock keeps a single timer, holds it while the tab is hidden and lets go of it
 * when the strip goes away. Until the browser has the time, the rows use the server's, so the
 * first paint matches the page.
 */
export function LiveStripClock({
  serverNowMs,
  closesAt,
  children,
}: {
  serverNowMs: number;
  /** When each row's first lot closes (ISO), for the rows that have no lot closing yet. */
  closesAt: readonly string[];
  children: React.ReactNode;
}) {
  const moments = React.useMemo(() => closesAt.map((at) => Date.parse(at)), [closesAt]);
  const tick = useCountdownTick(moments, { surface: "card" });
  return <NowContext.Provider value={tick ?? serverNowMs}>{children}</NowContext.Provider>;
}

/**
 * One row's status line. The digits are tabular and the count sits in a fixed-width figure (7 characters through the final hour, where it changes every second), so
 * nothing moves as they change. The ticking text is not a live region (it would read out every
 * second); a separate hidden status speaks only when the sale is closing now.
 */
export function LiveSaleStatus(input: LiveStatusInput) {
  const now = React.useContext(NowContext);
  if (now === null) return <>{liveStatus(input, Date.now()).text}</>;
  const status = liveStatus(input, now);
  return (
    <span data-live-status className="tabular-nums">
      <span aria-hidden={status.announce || undefined}>
        {status.figure ? (
          <>
            {status.figure.lead}
            <span
              className="inline-block text-left"
              style={{ minWidth: `${status.figure.widthCh}ch` }}
            >
              {status.figure.value}
            </span>
            {status.figure.tail}
          </>
        ) : (
          status.text
        )}
      </span>
      <output className="sr-only">{status.announce ? status.text : ""}</output>
    </span>
  );
}
