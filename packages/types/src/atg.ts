import type { SaleStatus } from "./sale.js";

/** LAX-side lifecycle of a sale pushed to the ATG White Label. */
export type AtgRemoteStatus = "pending" | "created" | "approved" | "published" | "closed";

export type AtgSyncAction = "push" | "publish" | "close";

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
export const ATG_DISTRIBUTIONS = ["private_test", "public_marketplace"] as const;
export type AtgDistribution = (typeof ATG_DISTRIBUTIONS)[number];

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

/** GetLots `Status` of a lot that sold. */
export const ATG_SOLD_LOT_STATUS_CODE = "4";
/** GetLots `Status` of a lot that ended without a sale. */
export const ATG_NOT_SOLD_LOT_STATUS_CODE = "2";

/** GetLots statuses that mean a lot has finished: not sold or sold. */
export const ATG_ENDED_LOT_STATUS_CODES = [
  ATG_NOT_SOLD_LOT_STATUS_CODE,
  ATG_SOLD_LOT_STATUS_CODE,
] as const;

/**
 * The one "sold" rule: the lot is flagged sold, or its status says so. The SQL counts and the
 * admin summary use it too, through this function or {@link ATG_SOLD_LOT_STATUS_CODE}.
 */
export function isAtgLotSold(lot: AtgLotPoll): boolean {
  return lot.sold === true || lot.remoteStatus === ATG_SOLD_LOT_STATUS_CODE;
}

/** The one rule for whether a polled lot is still open, sold or not sold. */
export function atgLotOutcome(lot: AtgLotPoll): AtgLotOutcome {
  if (isAtgLotSold(lot)) return "sold";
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
    blockers.push("This sale is published on lax.bid. Unpublish it there first.");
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

/** Which platform may take bids for this sale (computed; not stored). */
export type AtgSellingPlatform = "free" | "lax" | "atg";

export type AtgOwnershipState = AtgSellingPlatform | "cancelled";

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
  /** The sale's page on LAX Auctions, entered by staff; null when none is set. */
  atgWhiteLabelUrl?: string | null;
};

/** What the public catalogue says about one lot of an ATG-run sale. */
export type AtgLotPublicResult = {
  outcome: AtgLotOutcome;
  /** The hammer in major units ("9200.00"); null until ATG reports one. */
  hammerPrice: string | null;
};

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
  /** The sale's page on LAX Auctions, entered by staff; null when none is set. */
  whiteLabelUrl: string | null;
  results: AtgSaleResultRow[];
  /** The sale's own end time (ISO); lots may stay open on ATG for a while after it. */
  saleEndsAt: string | null;
  lots: AtgLotSyncView[];
};

/** How long lots may go without one ending before staff are asked to check the open ones. */
export const ATG_STALL_MS = 30 * 60 * 1000;

/** A lot named in the close prompt: its number, and its title for a lot that has none. */
export type AtgOpenLotRef = { lotNumber: number | null; title: string };

/** The prompt to staff once lots of a published auction have ended on ATG. */
export type AtgCloseAdvice = {
  /**
   * `progress`: lots are still closing; information only, no close action.
   * `check`: lots are still open but the close has stalled (or their status is unrecognised); staff
   * are asked to check them in Toolbox and may close.
   * `ready`: nothing is open; staff may close.
   */
  kind: "progress" | "check" | "ready";
  /** Lots sent to ATG, and how many of them ATG reports ended. */
  sentCount: number;
  endedCount: number;
  /** Open lots whose polled status LAX does not recognise. A lot not polled yet is never here. */
  unknownStatusLots: AtgOpenLotRef[];
  /** In `check`: the other open lots, which have ended nothing for 30 minutes (or are not read yet). */
  stalledLots: AtgOpenLotRef[];
  /** When the last reported lot ended on ATG; null when ATG gave no end time. */
  lastLotEndedAt: string | null;
};

/** A status LAX knows nothing about. A null status is "not read yet", never unrecognised. */
function hasUnknownStatus(lot: Pick<AtgLotSyncView, "remoteStatus">): boolean {
  return lot.remoteStatus != null && atgLotStatusLabel(lot.remoteStatus) === null;
}

/**
 * What staff are told about closing the auction. Only a published auction with at least one ended
 * lot says anything. While lots are closing it is information only. Once the sale's end time has
 * passed, staff are asked to check the open lots when every open lot has an unrecognised status, or
 * the close has stalled, meaning none has ended in
 * the last 30 minutes (measured from the latest lot end, or from the sale's end when none has a
 * time). A normal close can run past 30 minutes, because ATG ends lots one by one, so the sale's
 * end time alone never decides. With nothing open staff are told it is ready.
 */
export function atgCloseAdvice(
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results" | "saleEndsAt">,
  now: Date,
): AtgCloseAdvice | null {
  if (view.remoteStatus !== "published") return null;
  const sent = view.lots.filter((lot) => lot.atgLotId !== null);
  const open = sent.filter((lot) => !isAtgLotEnded(lot));
  const endedCount = sent.length - open.length;
  if (endedCount === 0) return null;
  const endsMs = view.saleEndsAt ? Date.parse(view.saleEndsAt) : Number.NaN;
  const lotEnds = view.results
    .map((row) => (row.endTimeUtc ? Date.parse(row.endTimeUtc) : Number.NaN))
    .filter((ms) => Number.isFinite(ms));
  const latestEnd = lotEnds.length > 0 ? Math.max(...lotEnds) : null;
  const ref = (lot: AtgLotSyncView): AtgOpenLotRef => ({
    lotNumber: lot.lotNumber,
    title: lot.title,
  });
  const base = {
    sentCount: sent.length,
    endedCount,
    lastLotEndedAt: latestEnd !== null ? new Date(latestEnd).toISOString() : null,
  };
  if (open.length === 0) {
    return { kind: "ready", ...base, unknownStatusLots: [], stalledLots: [] };
  }
  const salePassed = Number.isFinite(endsMs) && now.getTime() >= endsMs;
  const sinceMs = latestEnd ?? (Number.isFinite(endsMs) ? endsMs : null);
  const stalled = sinceMs !== null && now.getTime() - sinceMs > ATG_STALL_MS;
  const unknown = open.filter(hasUnknownStatus);
  const allUnknown = unknown.length === open.length;
  const check = salePassed && (stalled || allUnknown);
  return {
    kind: check ? "check" : "progress",
    ...base,
    unknownStatusLots: check ? unknown.map(ref) : [],
    stalledLots: check ? open.filter((lot) => !hasUnknownStatus(lot)).map(ref) : [],
  };
}

/** Lots sent to ATG that ATG has not reported ended. */
export function atgOpenLotCount(
  lots: readonly Pick<AtgLotSyncView, "atgLotId" | "remoteStatus" | "sold">[],
): number {
  return lots.filter((lot) => lot.atgLotId !== null && !isAtgLotEnded(lot)).length;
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

const ATG_BADGE_HINT =
  "Bidding happens on the ATG White Label (auctions.lax.bid). Publish, cancel and delete are disabled here.";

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
      label: "lax.bid",
      description: "Bidding happens on lax.bid. ATG push and publish are disabled for this sale.",
    };
  }
  if (sellingPlatform === "atg") {
    return remoteStatus === "published"
      ? { platform: "atg", label: "ATG · Live", description: ATG_BADGE_HINT }
      : {
          platform: "atg",
          label: "ATG · Ended",
          description:
            "The ATG auction closed with lots sold. The sale stays on ATG and is settled manually.",
        };
  }
  if (!linked) return null;
  if (remoteStatus === "closed") {
    return {
      platform: "atg",
      label: "ATG · Closed",
      description:
        "The ATG auction closed with nothing sold. The sale is free to publish on lax.bid.",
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

/** Header badge for a lot: its ATG state when linked, or lax.bid when its sale sells there. */
export function atgLotSellingBadge(summary: AtgLotSellingSummary): AtgSellingBadge | null {
  const salePlatform = summary.sale?.sellingPlatform;
  if (salePlatform === "lax") {
    return {
      platform: "lax",
      label: "lax.bid",
      description: "This lot sells on lax.bid with the rest of its sale.",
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
