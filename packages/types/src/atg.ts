import type { SaleStatus } from "./sale.js";

/** LAX-side lifecycle of a sale pushed to the ATG White Label. */
export type AtgRemoteStatus = "pending" | "created" | "approved" | "published" | "closed";

export type AtgSyncAction = "push" | "publish" | "close";

/** Everything staff can ask the sync to do for one sale: a sync action, or a fresh check of ATG. */
export type AtgSaleAction = AtgSyncAction | "poll";

// Defined on their own so sale.ts can use them without importing this module (which imports sale.ts).
import type { AtgDistribution, AtgOwnershipState } from "./selling-platform.js";
export type {
  AtgDistribution,
  AtgOwnershipState,
  AtgSellingPlatform,
} from "./selling-platform.js";

/** ATG allows only these auction types for LAX. */
export const ATG_AUCTION_TYPES = ["Timed", "Live"] as const;
export type AtgAuctionType = (typeof ATG_AUCTION_TYPES)[number];

/**
 * Which auction types staff can choose. `Live` stays off until ATG confirms its live-auction
 * internet surcharge: the worker's fee table (`ATG_AUCTION_FEES` in
 * apps/worker/src/integrations/atg/atg-fees.ts) has no Live rate and refuses to send such a sale.
 * Turn this on together with that rate.
 */
export const ATG_AUCTION_TYPE_AVAILABLE: Record<AtgAuctionType, boolean> = {
  Timed: true,
  Live: false,
};

export function isAtgAuctionTypeAvailable(type: AtgAuctionType): boolean {
  return ATG_AUCTION_TYPE_AVAILABLE[type];
}

/** Why staff cannot move a sale to an unavailable auction type (API refusal message). */
export const ATG_LIVE_UNAVAILABLE_MESSAGE =
  "ATG has not confirmed its internet surcharge for live auctions. Ask ATG Seller Support before sending this sale.";

/** Short hint shown next to the unavailable choice. */
export const ATG_LIVE_UNAVAILABLE_HINT =
  "Not available yet: ATG hasn't confirmed its live-auction fees.";

/**
 * Where ATG lists the auction. `private_test` sends `Private: true` (hidden from public
 * listings); `public_marketplace` lists it on both the White Label and The Saleroom. ATG has not
 * confirmed a public White-Label-only mode, so none is offered.
 */
export const ATG_DISTRIBUTIONS = [
  "private_test",
  "public_marketplace",
] as const satisfies readonly AtgDistribution[];

export type AtgSaleSettings = {
  auctionType: AtgAuctionType;
  distribution: AtgDistribution;
};

export const DEFAULT_ATG_SALE_SETTINGS: AtgSaleSettings = {
  auctionType: "Timed",
  distribution: "private_test",
};

/** The auction type is fixed once ATG has created the auction. */
export function canChangeAtgAuctionType(state: { linked: boolean }): boolean {
  return !state.linked;
}

/**
 * GetLots `Status` integers ATG documented (Oct 2026). `3` is not in the table.
 * GetSaleResults uses the string names.
 */
export const ATG_LOT_STATUSES = {
  0: "WaitingToBeOffered",
  1: "Offered",
  2: "NotSold",
  4: "Sold",
} as const;

const ATG_LOT_STATUS_LABEL: Record<keyof typeof ATG_LOT_STATUSES, string> = {
  0: "Not yet offered",
  1: "Offered",
  2: "Not sold",
  4: "Sold",
};

/** Staff label for a documented lot status, or null when the code is missing or unknown. */
export function atgLotStatusLabel(status: string | number | null | undefined): string | null {
  if (status == null || status === "") return null;
  const code = typeof status === "number" ? status : Number(status);
  if (!Number.isInteger(code)) return null;
  return ATG_LOT_STATUS_LABEL[code as keyof typeof ATG_LOT_STATUSES] ?? null;
}

/** Where one ATG lot stands from the status the worker polls: still open, sold or not sold. */
export type AtgLotOutcome = "open" | "sold" | "not_sold";

/** The fields of a polled lot that say whether it has finished. */
export type AtgLotPoll = {
  /** GetLots `Status` stored as a decimal string; null before the first poll. */
  remoteStatus: string | null | undefined;
  sold: boolean | null | undefined;
};

/** GetLots status of a lot ATG sold. */
export const ATG_SOLD_LOT_STATUS_CODE = "4";
/** GetLots status of a lot ATG offered and did not sell. */
export const ATG_NOT_SOLD_LOT_STATUS_CODE = "2";
/**
 * GetLots statuses that mean a lot has finished. Any other status (waiting, offered, or one ATG
 * has not documented) leaves the lot open.
 */
export const ATG_ENDED_LOT_STATUS_CODES = [
  ATG_NOT_SOLD_LOT_STATUS_CODE,
  ATG_SOLD_LOT_STATUS_CODE,
] as const;

/**
 * The one rule for whether a polled lot is still open, sold or not sold. The SQL twin is
 * `atgLotSoldSql` / `atgLotEndedSql` in the persistence package; keep them together.
 */
export function atgLotOutcome(lot: AtgLotPoll): AtgLotOutcome {
  if (lot.sold === true || lot.remoteStatus === ATG_SOLD_LOT_STATUS_CODE) return "sold";
  return lot.remoteStatus === ATG_NOT_SOLD_LOT_STATUS_CODE ? "not_sold" : "open";
}

/** Whether the polled lot has finished on ATG, whatever its result. */
export function isAtgLotEnded(lot: AtgLotPoll): boolean {
  return atgLotOutcome(lot) !== "open";
}

/** Bidding is over once every lot has ended; a sale with no lots is never over. */
export function isAtgBiddingEnded(lots: readonly AtgLotPoll[]): boolean {
  return lots.length > 0 && lots.every(isAtgLotEnded);
}

/** Distribution can change until the auction is published (post-publish semantics unconfirmed). */
export function canChangeAtgDistribution(state: { remoteStatus: AtgRemoteStatus | null }): boolean {
  return state.remoteStatus !== "published" && state.remoteStatus !== "closed";
}

/** Names lots in a blocker: up to three titles, then a count of the rest. */
function lotTitles(titles: string[]): string {
  const shown = titles.slice(0, 3).map((title) => `“${title}”`);
  const rest = titles.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length === 1) return shown[0] ?? "";
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/**
 * Why this sale is not ready to publish on ATG, from the admin view (push adds more). Lot sync
 * errors are left out: the tab reports them once, above everything else.
 */
export function atgReadinessBlockers(view: {
  sellingPlatform: AtgOwnershipState;
  saleCancelled: boolean;
  lastError: string | null;
  lots: Array<{ lotNumber: number | null; title: string }>;
}): string[] {
  const blockers: string[] = [];
  if (view.sellingPlatform === "lax") {
    blockers.push("This sale is published on lax bid. Unpublish it there first.");
  }
  if (view.saleCancelled) {
    blockers.push("This sale is cancelled in LAX.");
  }
  const unnumbered = view.lots.filter((lot) => lot.lotNumber == null).map((lot) => lot.title);
  if (unnumbered.length > 0) {
    blockers.push(
      unnumbered.length === 1
        ? `${lotTitles(unnumbered)} needs a lot number.`
        : `${lotTitles(unnumbered)} need lot numbers.`,
    );
  }
  if (view.lastError?.includes("did not confirm the new auction")) {
    blockers.push("The last create may have reached ATG. Check Toolbox before pushing again.");
  }
  return blockers;
}

export type ResolveSaleSellingPlatformInput = {
  saleStatus: SaleStatus;
  atgRemoteStatus: AtgRemoteStatus | null;
  /** At least one row in `atg_auction_link`. */
  atgLinked: boolean;
  atgSoldLotCount: number;
};

/**
 * Single source of truth for the one-platform-per-sale rule.
 * LAX draft + ATG draft/closed-with-no-sales => free; LAX published => lax; ATG published or closed-with-sales => atg.
 */
export function resolveSaleSellingPlatform(
  input: ResolveSaleSellingPlatformInput,
): AtgOwnershipState {
  const { saleStatus, atgRemoteStatus, atgLinked, atgSoldLotCount } = input;
  if (saleStatus === "cancelled") return "cancelled";
  if (saleStatus === "scheduled" || saleStatus === "active" || saleStatus === "ended") {
    return "lax";
  }
  if (!atgLinked) return "free";
  if (atgRemoteStatus === "published") return "atg";
  if (atgRemoteStatus === "closed" && atgSoldLotCount >= 1) return "atg";
  return "free";
}

export function canPublishSaleOnLax(state: AtgOwnershipState): boolean {
  return state === "free";
}

export function canPushOrPublishSaleOnAtg(state: AtgOwnershipState): boolean {
  return state !== "cancelled" && state !== "lax";
}

export type AtgSaleOwnershipSnapshot = {
  saleStatus: SaleStatus;
  atgRemoteStatus: AtgRemoteStatus | null;
  atgLinked: boolean;
  atgSoldLotCount: number;
  sellingPlatform: AtgOwnershipState;
  /** Where ATG lists the auction; only `public_marketplace` is shown on the public catalogue. */
  atgDistribution: AtgDistribution;
  /** Lots sent to ATG, and how many of them ATG has reported ended. */
  atgLotCount: number;
  atgEndedLotCount: number;
  /** The sale's page on lax auctions, entered by staff; null when none is set. */
  atgWhiteLabelUrl?: string | null;
  /** The sale's page on the-saleroom, added by staff; null when none. */
  atgSaleroomUrl?: string | null;
  /** The last sync or fee check left an error, so ATG may not hold LAX's current fees. */
  atgHasSyncError?: boolean;
  /** Steps and checks of the link, as ISO instants; null until they happen. Staff reads only. */
  atgApprovedAt?: string | null;
  atgPublishedAt?: string | null;
  atgClosedAt?: string | null;
  atgLastPolledAt?: string | null;
  /** How the auction is run on ATG (timed or live). */
  atgAuctionType?: AtgAuctionType;
  /** What the last read of the auction itself found; null until the first read. */
  atgRemoteCheckedAt?: string | null;
  atgRemotePublished?: boolean | null;
  atgRemoteMissingAt?: string | null;
  /** The start and end ATG holds for the auction, as the poll last read them. */
  atgRemoteStartsAt?: string | null;
  atgRemoteEndsAt?: string | null;
  /** The sale's own times as ISO instants, so the state staff see can be read from this alone. */
  saleStartTime: string;
  saleEndTime: string | null;
};

/** What the public catalogue says about one lot of an ATG-run sale. */
export type AtgLotPublicResult = {
  outcome: AtgLotOutcome;
  /** The hammer in major units ("9200.00"); null until ATG reports one. */
  hammerPrice: string | null;
  /** Bids ATG reports on the lot. */
  numberOfBids: number;
};

/**
 * Why a lot ATG holds cannot be moved, detached or deleted in LAX: it sold there, or it has bids.
 * The server guard and the staff lists read this one rule, so a menu never offers what the server
 * would refuse. Null when the lot may go.
 */
export function atgLotMoveBlock(lot: {
  sold: boolean;
  numberOfBids: number;
}): "sold" | "bids" | null {
  if (lot.sold) return "sold";
  return lot.numberOfBids > 0 ? "bids" : null;
}

/** Shown beside the locked zone field in the sale form. */
export const ATG_TIME_ZONE_LOCKED_NOTE =
  "On ATG: the time zone is fixed while ATG holds this auction.";

/** The ownership facts that decide whether ATG holds a sale's times. */
export type AtgZoneOwnership = {
  remoteStatus: AtgRemoteStatus | null;
  sellingPlatform: AtgOwnershipState;
};

/**
 * ATG shows the sale's times in the zone it was first sent with, so the zone cannot change while
 * ATG has the auction (created, approved or published) or while the sale is ATG-owned after close.
 */
export function isSaleZoneFixedByAtg(ownership: AtgZoneOwnership): boolean {
  return (
    ownership.remoteStatus === "created" ||
    ownership.remoteStatus === "approved" ||
    ownership.remoteStatus === "published" ||
    ownership.sellingPlatform === "atg"
  );
}

export type AtgLotChannelState = {
  linked: boolean;
  numberOfBids: number;
  sold: boolean;
};

export type AtgIntegrationStatus = {
  enabled: boolean;
  whiteLabelBaseUrl: string | null;
};

/** BullMQ job visibility for the admin ATG tab. */
export type AtgSyncJobState = "waiting" | "active" | "failed" | "done";

/** One `GetSaleResults` row as stored by the worker (no bidder names). */
export type AtgSaleResultRow = {
  atgLotId: string | null;
  lotNumber: string | null;
  lotStatus: string | null;
  numberOfBids: number | null;
  paddleNumber: string | null;
  hammerPrice: number | null;
  totalHammerPrice: number | null;
  endTimeUtc: string | null;
};

export type AtgLotSyncView = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  atgLotId: string | null;
  imageCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** GetLots `Status` stored as a decimal string (`0`, `1`, `2`, `4`, or an unknown code). */
  remoteStatus: string | null;
  sold: boolean | null;
  hammerPrice: string | null;
  currentMaxBid: string | null;
  numberOfBids: number | null;
  lastPolledAt: string | null;
};

export type AtgSaleSyncView = {
  saleId: string;
  saleStatus: SaleStatus;
  sellingPlatform: AtgOwnershipState;
  /** Cancelled in LAX: push and publish are refused; a linked auction can still be closed. */
  saleCancelled: boolean;
  linked: boolean;
  atgAuctionId: string | null;
  remoteStatus: AtgRemoteStatus | null;
  /** When ATG staff approved the auction in Toolbox, as seen by the worker; null until then. */
  approvedAt: string | null;
  publishedAt: string | null;
  closedAt: string | null;
  lastSyncedAt: string | null;
  lastPolledAt: string | null;
  lastError: string | null;
  settings: AtgSaleSettings;
  settingsUpdatedAt: string | null;
  /** The sale's page on lax auctions, entered by staff; null when none is set. */
  whiteLabelUrl: string | null;
  /** The sale's page on the-saleroom, added by staff; null when none. */
  saleroomUrl: string | null;
  results: AtgSaleResultRow[];
  lots: AtgLotSyncView[];
};

/** How long after the sale's end an open lot is treated as overdue. */
export const ATG_LOT_OVERDUE_MS = 30 * 60 * 1000;

/**
 * What staff are told about closing a published auction once lots have ended on ATG:
 * - `closing`: lots are still ending on their own; information only, nothing to do.
 * - `ready`: every lot has ended; time to close.
 * - `check`: only after the sale's end time: no lot has ended for 30 minutes (from the latest end,
 *   or from the sale's end if none has yet) or every open lot has a status LAX does not recognise; staff check them in Toolbox, then can close.
 */
export type AtgCloseAdvice =
  | { kind: "closing"; endedCount: number; totalCount: number }
  | { kind: "ready"; lastLotEndedAt: string | null }
  | {
      kind: "check";
      /** Open lots whose status is missing or not one ATG documented, by lot ("Lot 12"). */
      unrecognisedLots: string[];
      /** Open lots with a documented status when nothing has ended for 30 minutes. */
      overdueLots: string[];
      lastLotEndedAt: string | null;
    };

function lastLotEndedAt(results: ReadonlyArray<{ endTimeUtc: string | null }>): string | null {
  const ends = results
    .map((row) => (row.endTimeUtc ? Date.parse(row.endTimeUtc) : Number.NaN))
    .filter((ms) => Number.isFinite(ms));
  return ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null;
}

/** How staff name a lot: "Lot 12", or its title when it has no number. */
function atgLotName(lot: { lotNumber: number | null; title: string }): string {
  return lot.lotNumber !== null ? `Lot ${lot.lotNumber}` : lot.title;
}

/** See {@link AtgCloseAdvice}. Null before any lot has ended and while nothing looks wrong. */
export function atgCloseAdvice(
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results">,
  sale: { endTime: Date; now: Date },
): AtgCloseAdvice | null {
  if (view.remoteStatus !== "published") return null;
  const sent = view.lots.filter((lot) => lot.atgLotId !== null);
  if (sent.length === 0) return null;
  const endedAt = lastLotEndedAt(view.results);
  if (isAtgBiddingEnded(sent)) return { kind: "ready", lastLotEndedAt: endedAt };

  const open = sent.filter((lot) => !isAtgLotEnded(lot));
  const endedCount = sent.length - open.length;
  // A status not read yet (null) is not "unrecognised": it only means ATG has not been polled.
  const unknown = (lot: (typeof open)[number]) =>
    lot.remoteStatus !== null && atgLotStatusLabel(lot.remoteStatus) === null;
  const unrecognised = open.filter(unknown);
  const pastEnd = sale.now.getTime() > sale.endTime.getTime();
  // Stalled: lots are open and none has ended for 30 minutes, counted from the latest end so far,
  // or from the sale's end when nothing has ended yet. A slow, steady close is never stalled.
  const since = endedAt
    ? Math.max(Date.parse(endedAt), sale.endTime.getTime())
    : sale.endTime.getTime();
  const stalled = pastEnd && sale.now.getTime() - since > ATG_LOT_OVERDUE_MS;
  const unrecognisedOnly = unrecognised.length > 0 && unrecognised.length === open.length;
  if (pastEnd && (stalled || unrecognisedOnly)) {
    return {
      kind: "check",
      unrecognisedLots: unrecognised.map(atgLotName),
      overdueLots: stalled ? open.filter((lot) => !unknown(lot)).map(atgLotName) : [],
      lastLotEndedAt: endedAt,
    };
  }
  return endedCount > 0 ? { kind: "closing", endedCount, totalCount: sent.length } : null;
}

/**
 * Small ownership summary for admin headers and list markers. Built by the API from the same
 * inputs as {@link resolveSaleSellingPlatform}, so it can never disagree with the server guards.
 */
export type AtgSaleSellingSummary = {
  sellingPlatform: AtgOwnershipState;
  /** The sale has an ATG auction id (it was created on ATG at least once). */
  linked: boolean;
  remoteStatus: AtgRemoteStatus | null;
  /** When ATG staff approved the auction in Toolbox; null until then. */
  approvedAt: string | null;
  soldLotCount: number;
};

/** ATG link state for one lot plus its sale's summary. `lot` is null when never sent to ATG. */
export type AtgLotSellingSummary = {
  saleId: string | null;
  sale: AtgSaleSellingSummary | null;
  lot: {
    /** GetLots `Status` stored as a decimal string. */
    remoteStatus: string | null;
    lastError: string | null;
    sold: boolean | null;
    numberOfBids: number | null;
  } | null;
};

/** Builds the summary from the ownership inputs; ownership always goes through the SSOT. */
export function toAtgSaleSellingSummary(
  input: ResolveSaleSellingPlatformInput & { atgApprovedAt: string | null },
): AtgSaleSellingSummary {
  return {
    sellingPlatform: resolveSaleSellingPlatform(input),
    linked: input.atgLinked,
    remoteStatus: input.atgRemoteStatus,
    approvedAt: input.atgApprovedAt,
    soldLotCount: input.atgSoldLotCount,
  };
}

export type AtgSellingBadge = {
  platform: "lax" | "atg";
  label: string;
  /** Plain-language explanation for the tooltip and screen readers. */
  description: string;
};

/** What "On ATG" means, on the sale header and on the Sales list. */
export const ATG_RUNS_ON_HINT =
  "Bidding happens on lax auctions (auctions.lax.bid), run by ATG. Publish, cancel and delete are done on ATG.";

/**
 * Header badge for a sale. Null when the status badge already says it all (unlinked draft,
 * cancelled). Ownership comes from `sellingPlatform`; the ATG stage only refines the label.
 */
export function atgSaleSellingBadge(summary: AtgSaleSellingSummary): AtgSellingBadge | null {
  const { sellingPlatform, linked, remoteStatus, approvedAt } = summary;
  if (sellingPlatform === "cancelled") return null;
  if (sellingPlatform === "lax") {
    return {
      platform: "lax",
      label: "lax bid",
      description: "Bidding happens on lax bid. ATG push and publish are disabled for this sale.",
    };
  }
  if (sellingPlatform === "atg") {
    // The status badge says the state; this one only says where the sale runs.
    return { platform: "atg", label: "On ATG", description: ATG_RUNS_ON_HINT };
  }
  if (!linked) return null;
  if (remoteStatus === "closed") {
    return {
      platform: "atg",
      label: "ATG · Closed",
      description:
        "The ATG auction closed with nothing sold. The sale is free to publish on lax bid.",
    };
  }
  const approved = approvedAt != null || remoteStatus === "approved";
  return {
    platform: "atg",
    label: approved ? "ATG · Approved" : "ATG · Draft",
    description: approved
      ? "ATG approved this auction. It is not published on ATG yet."
      : "This sale is on ATG as an unpublished draft. It is not taking bids anywhere yet.",
  };
}

/** Staff label for a lot pushed to ATG; known GetLots codes win, then sold and bid counts. */
export function atgLotStateLabel(lot: NonNullable<AtgLotSellingSummary["lot"]>): string | null {
  if (lot.lastError) return "Sync error";
  const documented = atgLotStatusLabel(lot.remoteStatus);
  if (documented) return documented;
  if (lot.sold) return "Sold";
  const bids = lot.numberOfBids ?? 0;
  if (bids > 0) return bids === 1 ? "1 bid" : `${bids} bids`;
  return null;
}

/** Header badge for a lot: its ATG state when linked, or lax bid when its sale sells there. */
export function atgLotSellingBadge(summary: AtgLotSellingSummary): AtgSellingBadge | null {
  const salePlatform = summary.sale?.sellingPlatform;
  if (salePlatform === "lax") {
    return {
      platform: "lax",
      label: "lax bid",
      description: "This lot sells on lax bid with the rest of its sale.",
    };
  }
  if (salePlatform === "cancelled") return null;
  if (summary.lot) {
    const state = atgLotStateLabel(summary.lot);
    return {
      platform: "atg",
      label: state ? `On ATG · ${state}` : "On ATG",
      description: "This lot is listed on the ATG White Label (auctions.lax.bid).",
    };
  }
  return null;
}

/** Whether a list row gets the compact ATG marker (same rule as the header badge). */
export function isSaleOnAtg(summary: AtgSaleSellingSummary | null | undefined): boolean {
  return summary != null && atgSaleSellingBadge(summary)?.platform === "atg";
}

export function isLotOnAtg(summary: AtgLotSellingSummary | null | undefined): boolean {
  return summary != null && atgLotSellingBadge(summary)?.platform === "atg";
}
