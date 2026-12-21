"use client";

import {
  type DisplayBidTick,
  formatDisplayLeaderLabel,
} from "@/features/saleroom/lib/display-bid-ticks";
import {
  displayBidRowClassName,
  displayLeadingBidRowClassName,
} from "@/features/saleroom/lib/display-session-status-presentation";
import { formatMoney } from "@/lib/ui/format";

type Props = {
  recentBids: DisplayBidTick[];
  leaderPaddleNumber: number | null;
  bidCount: number;
  bidCurrency: string;
};

function rowLabel(tick: DisplayBidTick, leaderPaddleNumber: number | null, isLeading: boolean) {
  if (isLeading) {
    return formatDisplayLeaderLabel(tick.placedVia, leaderPaddleNumber) ?? "Bidder";
  }
  return formatDisplayLeaderLabel(tick.placedVia, null) ?? "Bidder";
}

export function SaleroomDisplayBidFeed({
  recentBids,
  leaderPaddleNumber,
  bidCount,
  bidCurrency,
}: Props) {
  return (
    <section
      className="min-h-[280px] rounded-2xl border border-lax-display-line-10 bg-lax-display-panel-60 p-6"
      aria-live="polite"
      aria-relevant="additions"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-lax-display-fg-50">Recent bids</p>
        <p className="text-sm tabular-nums text-lax-display-fg-40">
          {bidCount} bid{bidCount === 1 ? "" : "s"}
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        {recentBids.length === 0 ? (
          <p className="py-8 text-center text-lg text-lax-display-fg-40">
            {bidCount === 0 ? "Waiting for bids…" : "Live bidding in progress"}
          </p>
        ) : (
          recentBids.map((tick, index) => {
            const isLeading = index === 0;
            const label = rowLabel(tick, leaderPaddleNumber, isLeading);

            return (
              <div
                key={tick.id}
                className={isLeading ? displayLeadingBidRowClassName : displayBidRowClassName}
              >
                <div className="min-w-0">
                  <p className="text-xs text-lax-display-fg-45">{isLeading ? "Leading" : "Bid"}</p>
                  <p className="truncate text-2xl font-semibold text-lax-display-fg">{label}</p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold tabular-nums text-lax-display-fg">
                    {formatMoney(tick.amount, bidCurrency)}
                  </p>
                  {tick.isAutoBid ? (
                    <p className="mt-1 text-xs font-semibold text-lax-display-good-note">Auto</p>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
