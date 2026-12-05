import { classifyLotTimerState } from "@/lib/lot/classify-lot-timer-state";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import type { LotLifecycleKind as DomainLotLifecycleKind } from "@auction/domain";
import type { Lot, LotTimingSource, Sale } from "@auction/types";
import {
  isSaleroomDeliveryMode,
  isSaleroomGatedForOnlineBids,
  saleModeAllowsBidding,
  toLotCardTimingVM,
} from "@auction/validators";

/** The kinds, and the copy table keyed by them, live in the domain: one source for every surface. */
export type LotLifecycleKind = DomainLotLifecycleKind;

export type LotLifecycle = {
  kind: LotLifecycleKind;
  /** ms until next meaningful instant (open for scheduled, close for live/extended); null when terminal or unknown */
  msLeft: number | null;
  winnerId?: string | null;
};

export type LifecycleBadgeTone = "live" | "upcoming" | "warn" | "ended" | "muted";

export type LifecycleBadgeVM = {
  label: string;
  tone: LifecycleBadgeTone;
  pulse: boolean;
  /** When set, the badge links here (for example to the site where bidding takes place). */
  href?: string;
};

type LotLifecycleLot = Pick<Lot, "status" | "winnerId" | "currentPrice" | "id"> &
  LotTimingSource & {
    /** Public lot payloads hide the buyer and say only whether the lot sold. */
    hasWinner?: boolean | undefined;
    /** The winner did not pay and the lot is being offered on: it has ended, with no result yet. */
    resultPending?: boolean | undefined;
  };

type LotLifecycleSale =
  | (Pick<Sale, "status" | "deliveryMode"> & Partial<Pick<Sale, "allowOnlineBidsBeforeGoLive">>)
  | null;

/** An in-room-only sale takes no web bids: its lots are bid on in the room, by phone or by absentee. */
function isInRoomOnlySale(sale: LotLifecycleSale): boolean {
  return sale != null && !saleModeAllowsBidding(sale.deliveryMode);
}

/** An in-room lot while the room runs: on the block, or waiting its turn. */
function inRoomRunning(isOnBlock: boolean | undefined): LotLifecycle {
  return { kind: isOnBlock ? "inRoomOnBlock" : "inRoomLive", msLeft: null };
}

/**
 * What every card and badge passes when it shows a lot from a read: only the server says how a
 * lot ended, so a lot still open on the server whose planned close has passed (a room running
 * over its times) reads "closing", never as a result the device clock made up.
 */
export const SERVER_CLOSE_OPTIONS = { confirmClose: true } as const;

/**
 * Single source of truth for lot UX state (badges, banners, bid gating copy).
 * Online lots: pass parent sale when known so draft-sale catalogue shows as preLaunch.
 */
export function classifyLotLifecycle(
  lot: LotLifecycleLot,
  sale: LotLifecycleSale,
  nowMs: number,
  opts?: {
    recentlyExtended?: boolean;
    saleroomSessionActive?: boolean;
    saleroomSessionPaused?: boolean;
    isOnBlock?: boolean;
    /** When true, treat active lots as saleroom-gated even before Go Live. */
    saleroomGated?: boolean;
    /**
     * When true, a lot whose clock has run out but that the server has not closed is "closing",
     * not ended: the page never declares a result from the device clock.
     */
    confirmClose?: boolean;
  },
): LotLifecycle {
  if (lot.status === "voided") {
    return { kind: "withdrawn", msLeft: null };
  }
  if (lot.status === "cancelled") {
    return { kind: "cancelled", msLeft: null };
  }
  if (lot.status === "draft") {
    return { kind: "preLaunch", msLeft: null };
  }
  if (sale?.status === "draft" && lot.status === "scheduled") {
    return { kind: "preLaunch", msLeft: null };
  }

  if (lot.status === "ended") {
    if (lot.resultPending) return { kind: "endedPending", msLeft: null };
    if (lotWasSold(lot)) {
      return { kind: "endedSold", msLeft: null, winnerId: lot.winnerId ?? null };
    }
    return { kind: "endedNoSale", msLeft: null };
  }

  const timer = classifyLotTimerState(toLotCardTimingVM(lot), nowMs);
  const saleroomGated =
    opts?.saleroomGated ?? (sale != null ? isSaleroomGatedForOnlineBids(sale) : false);

  const inRoomOnly = isInRoomOnlySale(sale);

  if (timer.kind === "opensSoon") {
    return { kind: inRoomOnly ? "inRoomUpcoming" : "scheduled", msLeft: timer.msLeft };
  }

  const saleroomSessionPaused = opts?.saleroomSessionPaused === true;
  const saleroomSessionRunning = opts?.saleroomSessionActive === true || saleroomSessionPaused;

  // Session opts originate from the saleroom live provider, which only wraps
  // saleroom sales. When the parent sale is known we still verify it is a
  // saleroom delivery mode so a non-saleroom sale can never be forced under
  // saleroom control; when the sale is unknown (null) we trust the session
  // signal. This keeps the live and closed clock branches consistent.
  const saleSupportsSaleroom = sale == null || isSaleroomDeliveryMode(sale.deliveryMode);
  const saleroomSessionControls = saleroomSessionRunning && saleSupportsSaleroom;

  // Saleroom lots close by clerk hammer / no-sale, not by the catalog clock.
  // While a session is live or paused, non-terminal lots (active or scheduled
  // queue) stay under saleroom control even after `endTime` passes.
  const underSaleroomControl =
    (lot.status === "active" &&
      (timer.kind === "live"
        ? saleroomGated || saleroomSessionControls
        : timer.kind === "closed" && saleroomSessionControls)) ||
    (lot.status === "scheduled" && timer.kind === "closed" && saleroomSessionControls);

  if (underSaleroomControl) {
    if (saleroomSessionPaused) {
      return { kind: "saleroomPaused", msLeft: null };
    }
    if (inRoomOnly) return inRoomRunning(opts?.isOnBlock);
    return { kind: "liveSaleroom", msLeft: null };
  }

  // The sale's time has come but the auctioneer has not started: still the sale day, never a clock
  // that closes the lot.
  if (inRoomOnly && timer.kind === "live") {
    return { kind: "inRoomUpcoming", msLeft: 0 };
  }

  if (timer.kind === "live") {
    if (opts?.recentlyExtended) {
      return { kind: "extended", msLeft: timer.msLeft };
    }
    return { kind: "live", msLeft: timer.msLeft };
  }
  if (timer.kind === "closed") {
    // The room closes lots, not a clock: an in-room lot is never "closing".
    if (
      opts?.confirmClose &&
      !inRoomOnly &&
      (lot.status === "active" || lot.status === "scheduled")
    ) {
      return { kind: "closing", msLeft: 0 };
    }
    // The room decides when an in-room lot is over; the device clock never declares a result.
    if (inRoomOnly && (lot.status === "active" || lot.status === "scheduled")) {
      return inRoomRunning(opts?.isOnBlock);
    }
    if (lotWasSold(lot)) {
      return { kind: "endedSold", msLeft: null, winnerId: lot.winnerId ?? null };
    }
    return { kind: "endedNoSale", msLeft: null };
  }
  if (timer.kind === "cancelled") {
    return { kind: "cancelled", msLeft: null };
  }

  if (lot.status === "scheduled") {
    const startMs = new Date(lot.startTime ?? Number.NaN).getTime();
    if (Number.isFinite(startMs) && startMs > nowMs) {
      return { kind: "scheduled", msLeft: startMs - nowMs };
    }
    if (Number.isFinite(startMs) && startMs <= nowMs) {
      // The start has passed: an in-room lot is in the room once the session runs, else still
      // waiting for the auctioneer.
      if (inRoomOnly) {
        return saleroomSessionRunning
          ? inRoomRunning(opts?.isOnBlock)
          : { kind: "inRoomUpcoming", msLeft: 0 };
      }
      return { kind: "scheduled", msLeft: 0 };
    }
  }

  return { kind: "preLaunch", msLeft: null };
}

export function lifecycleBadge(lifecycle: LotLifecycle): LifecycleBadgeVM {
  switch (lifecycle.kind) {
    case "preLaunch":
      return { label: "Preview", tone: "muted", pulse: false };
    case "scheduled":
      return { label: "Opens soon", tone: "upcoming", pulse: false };
    case "live":
      return { label: "Live now", tone: "live", pulse: true };
    case "extended":
      return { label: "Extended", tone: "warn", pulse: true };
    case "closing":
      return { label: "Closing", tone: "warn", pulse: false };
    case "liveSaleroom":
      return { label: "Live in saleroom", tone: "live", pulse: true };
    case "saleroomPaused":
      return { label: "Auction paused", tone: "warn", pulse: false };
    case "inRoomUpcoming":
      return { label: "In the room", tone: "upcoming", pulse: false };
    case "inRoomLive":
    case "inRoomOnBlock":
      // Neutral with the live dot, as the approved lot page shows it.
      return { label: "Live · In the room", tone: "muted", pulse: true };
    case "endedSold":
      return { label: "Sold", tone: "ended", pulse: false };
    case "endedNoSale":
      return { label: "No sale", tone: "ended", pulse: false };
    case "endedPending":
      return { label: "Ended", tone: "ended", pulse: false };
    case "cancelled":
      return { label: "Cancelled", tone: "muted", pulse: false };
    case "withdrawn":
      return { label: "Withdrawn", tone: "muted", pulse: false };
    default: {
      const _never: never = lifecycle.kind;
      return _never;
    }
  }
}

/** Saleroom session: lot currently on the auction block. */
export function saleroomOnBlockBadge(): LifecycleBadgeVM {
  return { label: "On the block", tone: "live", pulse: true };
}

/** Image ring when a catalog lot is on the auction block (matches live-red badge accent). */
export const saleroomOnBlockRingClass = "ring-2 ring-live-red/40";
