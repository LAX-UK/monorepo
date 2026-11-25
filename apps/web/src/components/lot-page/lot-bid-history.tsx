"use client";

import { useLotPageViewContext } from "@/components/lot-page/lot-page-view-context";
import { buildLotHistoryView } from "@/lib/lot-page/lot-history-rows";
import { useClockNow } from "@/lib/time/use-clock";
import { Button } from "@auction/ui/lax/button";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useState } from "react";

/**
 * The bid history as a disclosure: closed it reads "6 bids"; open it lists the last three, newest
 * first, with "You" on the viewer's own and "Paddle ••47" on everyone else's, and "See all" for the
 * rest. A paddle shows only its last two digits; no bidder is ever named.
 */
export function LotBidHistory() {
  const { live, view, history, nowMs: pageNowMs } = useLotPageViewContext();
  // "2 minutes ago" moves on its own clock, not the page's, so the list redraws only when it can change.
  const nowMs = useClockNow(30_000) ?? pageNowMs;
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const listId = useId();

  // Until the first live read there is no history in the page (CO-7): its place, closed.
  if (!live) return <LotBidHistoryPending />;
  if (!view.sections.history) return null;
  const content = buildLotHistoryView(history, nowMs, showAll);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <section
      aria-label="Bid history"
      className={cn("mt-6 border-t border-lax-line", !open && "border-b")}
    >
      <h2 className="m-0">
        <Button
          variant="ghost"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
          className="-mx-1 h-13 w-[calc(100%+0.5rem)] justify-start gap-2 px-1 text-left font-normal"
        >
          <Chevron aria-hidden className="text-lax-muted" />
          <span className="font-semibold text-lax-fg">Bid history</span>
          <span className="flex-1 text-lax-muted">{content.summary}</span>
        </Button>
      </h2>
      <div id={listId} hidden={!open}>
        {content.rows.length > 0 ? (
          <ol className="m-0 mb-2 list-none p-0">
            {content.rows.map((row) => (
              <li
                key={row.key}
                className="grid min-h-10 grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-0 border-t border-lax-line-subtle px-1 py-2 text-lax-13 leading-5 sm:grid-cols-[6rem_minmax(0,1fr)_auto]"
              >
                <b className="text-lax-14 font-semibold tabular-nums">{row.amount}</b>
                {row.isViewer ? (
                  <span className="w-fit rounded-lax-badge bg-lax-neutral-bg px-2 text-lax-12 leading-5 font-medium text-lax-neutral-fg">
                    You
                  </span>
                ) : (
                  <span className="text-lax-fg">
                    {row.bidder.accessibleName ? (
                      <>
                        <span aria-hidden>{row.bidder.text}</span>
                        <span className="sr-only">{row.bidder.accessibleName}</span>
                      </>
                    ) : (
                      row.bidder.text
                    )}
                  </span>
                )}
                <span className="col-start-2 text-lax-muted sm:col-start-auto">{row.detail}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 border-t border-lax-line-subtle px-1 py-3 text-lax-13 leading-5 text-lax-muted">
            The first bid will appear here.
          </p>
        )}
        {!showAll && content.hiddenCount > 0 ? (
          <div className="pb-3">
            <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>
              See all {content.hiddenCount + content.rows.length} bids
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** The closed disclosure at its final size, with the count still to come. */
function LotBidHistoryPending() {
  return (
    <section
      aria-label="Bid history"
      aria-busy="true"
      className="mt-6 border-t border-b border-lax-line"
    >
      <h2 className="m-0">
        <span className="-mx-1 flex h-13 w-[calc(100%+0.5rem)] items-center gap-2 px-1 text-left font-normal">
          <ChevronDown aria-hidden className="text-lax-muted" />
          <span className="font-semibold text-lax-fg">Bid history</span>
          <Skeleton className="h-5 w-16" />
        </span>
      </h2>
    </section>
  );
}
