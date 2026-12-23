"use client";

import { timerText } from "@/components/lot-timer/format";
import { LotLifecycleStatusBadge } from "@/components/marketing/lot-lifecycle-status-badge";
import { useOnlineLotLifecycle } from "@/lib/context/online-lot-lifecycle";
import { useSaleroomLive } from "@/lib/context/saleroom-live-provider";
import {
  type LotLifecycle,
  SERVER_CLOSE_OPTIONS,
  classifyLotLifecycle,
  lifecycleBadge,
  saleroomOnBlockBadge,
} from "@/lib/lot/lot-lifecycle";
import { useClockNow } from "@/lib/time/use-clock";
import type { Lot, Sale } from "@auction/types";
import { cn } from "@auction/ui/lib/utils";
import { useMemo } from "react";

type LotPick = Pick<
  Lot,
  "status" | "startTime" | "endTime" | "winnerId" | "currentPrice" | "id"
> & {
  hasWinner?: boolean | undefined;
  resultPending?: boolean | undefined;
};
type SalePick =
  | (Pick<Sale, "status" | "deliveryMode"> & Partial<Pick<Sale, "allowOnlineBidsBeforeGoLive">>)
  | null;

type Props = {
  lot: LotPick;
  sale: SalePick;
  className?: string;
  /** Smaller typography for sidebar mirror */
  compact?: boolean;
  /** Hide countdown entirely. */
  suppressCountdown?: boolean;
  /** Hide countdown below `lg` (mobile sticky bar owns the timer). */
  hideCountdownOnMobile?: boolean;
  /** First `Date.now()` tick (e.g. from server render) so pill matches SSR lifecycle. */
  initialNowMs?: number;
};

function lifecycleDetail(
  lifecycle: LotLifecycle,
  opts?: { isOnBlock?: boolean; isSessionLive?: boolean },
): string | null {
  const isOnBlock = opts?.isOnBlock ?? false;
  const isSessionLive = opts?.isSessionLive ?? false;
  switch (lifecycle.kind) {
    case "preLaunch":
      return "This lot is in preview — bidding has not opened yet.";
    case "scheduled":
      return "Bidding opens soon — register to bid before the auctioneer starts the sale.";
    case "liveSaleroom":
      if (isOnBlock) {
        return "This lot is on the block in the saleroom — bidding closes when the auctioneer hammers.";
      }
      if (!isSessionLive) {
        return "This lot is sold live in the saleroom — online bidding opens when the auctioneer starts the sale.";
      }
      return "The saleroom session is live — lots close when the auctioneer hammers, not on a countdown timer.";
    case "saleroomPaused":
      return "The auction is paused — bidding will resume when the auctioneer continues.";
    case "endedSold":
    case "endedNoSale":
    case "endedPending":
    case "cancelled":
    case "withdrawn":
      return "Bidding is closed for this lot.";
    default:
      return null;
  }
}

/** "9 days 23 hours" or, beyond a week, "Ends Thu 12 Nov" / "Opens Thu 12 Nov". */
function timerLabel(kind: LotLifecycle["kind"], msLeft: number, now: number): string {
  const { words, date } = timerText(msLeft, now);
  if (!date) return words;
  return `${kind === "scheduled" ? "Opens" : "Ends"} ${date}`;
}

/** Live-updating pill + short countdown for scheduled / live / extended. */
export function LotStatePill({
  lot,
  sale,
  className,
  compact,
  suppressCountdown = false,
  hideCountdownOnMobile = false,
  initialNowMs,
}: Props) {
  // The server's reading until the shared clock is running, so the first paint matches.
  const tick = useClockNow(1000);
  const now = tick ?? initialNowMs ?? null;
  const onlineCtx = useOnlineLotLifecycle();
  const saleroomLive = useSaleroomLive();
  const isOnBlock = saleroomLive?.isLotOnBlock(lot.id) ?? false;
  const isSessionLive = saleroomLive?.isSessionLive ?? false;

  const recentlyExtended = onlineCtx?.extendedByMs != null && onlineCtx.extendedByMs > 0;
  const lifecycle = useMemo(
    () =>
      classifyLotLifecycle(lot, sale, now ?? 0, {
        ...SERVER_CLOSE_OPTIONS,
        recentlyExtended,
        saleroomSessionPaused: saleroomLive?.status === "paused",
        saleroomSessionActive: saleroomLive?.isSessionLive ?? false,
        isOnBlock,
      }),
    [
      lot,
      sale,
      now,
      recentlyExtended,
      saleroomLive?.status,
      saleroomLive?.isSessionLive,
      isOnBlock,
    ],
  );
  const badge = useMemo(() => {
    if (lifecycle.kind === "liveSaleroom" && isOnBlock) {
      return saleroomOnBlockBadge();
    }
    if (lifecycle.kind === "liveSaleroom" && !isSessionLive) {
      return { label: "Saleroom lot", tone: "upcoming" as const, pulse: false };
    }
    return lifecycleBadge(lifecycle);
  }, [lifecycle, isOnBlock, isSessionLive]);
  const detail = useMemo(
    () => lifecycleDetail(lifecycle, { isOnBlock, isSessionLive }),
    [lifecycle, isOnBlock, isSessionLive],
  );

  const countdown =
    now != null &&
    lifecycle.msLeft != null &&
    lifecycle.kind !== "liveSaleroom" &&
    lifecycle.kind !== "saleroomPaused" &&
    (lifecycle.kind === "scheduled" || lifecycle.kind === "live" || lifecycle.kind === "extended")
      ? timerLabel(lifecycle.kind, lifecycle.msLeft, now)
      : null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <LotLifecycleStatusBadge badge={badge} />
        {countdown && !suppressCountdown ? (
          <span
            className={cn(
              "whitespace-nowrap font-body tabular-nums text-on-surface-variant",
              compact ? "text-xs" : "text-sm",
              hideCountdownOnMobile && "hidden lg:inline",
            )}
            suppressHydrationWarning
          >
            {countdown}
          </span>
        ) : null}
      </div>
      {detail ? (
        <p className={cn("font-body text-on-surface-variant", compact ? "text-xs" : "text-sm")}>
          {detail}
        </p>
      ) : null}
    </div>
  );
}
