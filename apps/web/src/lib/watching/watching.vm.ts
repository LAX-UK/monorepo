import { type MyBidStatus, latestBidPerLot, myBidStatus } from "@/lib/bid/my-bid-status";
import type { BidWithLot, WatchlistWithLotRow } from "@/lib/data/dto/dashboard-dtos";
import { formatEstimateRange, formatMoney, lotChargeCurrency } from "@/lib/format-currency";
import { lotSoldForWithPremium } from "@/lib/lot-card/lot-card-line";
import { SERVER_CLOSE_OPTIONS, classifyLotLifecycle } from "@/lib/lot/lot-lifecycle";
import { lotPath } from "@/lib/seo/url";
import { matchesEveryWord, searchParam } from "@/lib/workspace/list-search";
import { LONDON_TIME_ZONE, formatMoment } from "@auction/datetime";
import {
  type BuyerPremiumSaleTerms,
  type DepartmentDisplayStyle,
  type LotMediaTreatmentIndex,
  isWatchedLotReminderKindOffered,
  lotLifecycleCopy,
  lotMediaTreatment,
} from "@auction/domain";
import type { Lot, LotStatus, Sale } from "@auction/types";
import type { StatusBadgeShape, StatusBadgeTone } from "@auction/ui/lax/status-badge";
import { isWithdrawnLot } from "@auction/validators";
import { type WatchedRowAtgSale, watchedAtgLot } from "./watched-atg-lot";
import type { WatchedLotReminderVm } from "./watched-lot-reminder.vm";

type PartnerSaleLink = Pick<Sale, "atgWhiteLabelUrl">;

/** The views of Watching, in order. The ids are the page's `?tab=` values. */
export const WATCHING_VIEWS = ["lots", "artists", "searches"] as const;
export type WatchingView = (typeof WATCHING_VIEWS)[number];

export const WATCHING_VIEW_LABEL: Record<WatchingView, string> = {
  lots: "Lots",
  artists: "Artists",
  searches: "Searches",
};

export function parseWatchingView(raw: string | string[] | null | undefined): WatchingView {
  const value = searchParam(raw);
  return (WATCHING_VIEWS as readonly string[]).includes(value ?? "")
    ? (value as WatchingView)
    : "lots";
}

/** Where a watched lot stands for the person: their bid first, then the lot's own moment. */
export type WatchedLotStanding =
  | "winning"
  | "outbid"
  | "maximum-set"
  | "not-bidding"
  | "sold"
  | "closed"
  | "ended"
  | "withdrawn";

const STANDING: Record<
  WatchedLotStanding,
  { label: string; tone: StatusBadgeTone; shape: StatusBadgeShape }
> = {
  winning: { label: "Winning", tone: "success", shape: "check" },
  outbid: { label: "Outbid", tone: "warning", shape: "alert" },
  "maximum-set": { label: "Maximum set", tone: "info", shape: "dot" },
  "not-bidding": { label: "Not bidding", tone: "neutral", shape: "ring" },
  sold: { label: "Sold", tone: "neutral", shape: "ring" },
  closed: { label: "Closed", tone: "neutral", shape: "ring" },
  ended: { label: "Ended", tone: "neutral", shape: "ring" },
  withdrawn: { label: "Withdrawn", tone: "neutral", shape: "ring" },
};

const BID_STANDING: Partial<Record<MyBidStatus, WatchedLotStanding>> = {
  winning: "winning",
  outbid: "outbid",
  "maximum-set": "maximum-set",
  absentee: "maximum-set",
};

const ENDED: ReadonlySet<LotStatus> = new Set(["ended", "cancelled", "voided"]);

/** Whether a lot with this status is over, so Watching files it under Ended. */
export function isEndedLotStatus(status: LotStatus): boolean {
  return ENDED.has(status);
}

export type WatchedLotRowVm = {
  lotId: string;
  /** Null once the lot's page is gone, so the row does not open. */
  href: string | null;
  title: string;
  image: string | null;
  /** How the lot's department shows its picture. */
  displayStyle: DepartmentDisplayStyle;
  lotLabel: string | null;
  saleTitle: string | null;
  /** "closes Today 18:00", "opens 26 Nov", "closed 2 Nov". */
  moment: string;
  standing: { label: string; tone: StatusBadgeTone; shape: StatusBadgeShape };
  /** Null when there is nothing safe to print. */
  figure: { value: string; label: string } | null;
  /** The link to the partner platform's sale, for a lot bid on there. */
  partnerLink: { label: string; href: string } | null;
  /** Bidding runs on a partner platform, so fewer reminders are offered. */
  biddingElsewhere: boolean;
  ended: boolean;
  /** For sorting: when it closes, and when it was watched. */
  closesAt: number;
  watchedAt: number;
  /** When the lot opens, for the reminder times. */
  startsAt: number;
  /** The person's reminder and note on it, when they set one. */
  reminder: WatchedLotReminderVm | null;
};

function standingOf(lot: Lot, bid: MyBidStatus | null): WatchedLotStanding {
  if (isWithdrawnLot(lot)) return "withdrawn";
  if (ENDED.has(lot.status)) {
    // An ended lot whose result is still open reads as ended: neither sold nor not sold.
    if (lot.resultPending) return "ended";
    return lot.hasWinner || lot.winnerId ? "sold" : "closed";
  }
  return (bid ? BID_STANDING[bid] : undefined) ?? "not-bidding";
}

function figureFor(
  lot: Lot,
  standing: WatchedLotStanding,
  premiumSale: BuyerPremiumSaleTerms | null,
): { value: string; label: string } {
  const money = (amount: string) => formatMoney(amount, lotChargeCurrency(lot));
  if (standing === "sold") {
    // What the buyer paid, as the lot card and the lot page print it. Without the sale's premium
    // there is nothing safe to add, so the figure is named for what it is: the hammer.
    const soldFor = lotSoldForWithPremium(lot, premiumSale);
    return soldFor === null
      ? { value: money(lot.currentPrice), label: "hammer price" }
      : { value: money(soldFor), label: "sold for" };
  }
  if (standing === "withdrawn") return { value: "–", label: "withdrawn" };
  if (standing === "closed") return { value: "–", label: "not sold" };
  if (standing === "ended") return { value: "–", label: "ended" };
  const opened = lot.status === "active";
  if (opened) return { value: money(lot.currentPrice), label: "current bid" };
  const estimate = lot.marketingDetails?.estimate;
  return estimate
    ? { value: formatEstimateRange(estimate), label: "estimate" }
    : { value: money(lot.startingPrice), label: "opening bid" };
}

function momentFor(lot: Lot, now: Date): string {
  // A withdrawn lot has no close to tell: its planned time may still be ahead.
  if (isWithdrawnLot(lot)) return "";
  if (ENDED.has(lot.status))
    return `closed ${formatMoment(lot.endTime, LONDON_TIME_ZONE, now, { time: false, inSentence: true })}`;
  if (lot.status === "active") {
    // A lot still open past its planned close (a sale running over, lots closing one by one) is
    // closing, by the lot page's own classification: a past close is never told as a date.
    const lifecycle = classifyLotLifecycle(lot, null, now.getTime(), SERVER_CLOSE_OPTIONS);
    if (lifecycle.kind === "closing") return lotLifecycleCopy("closing").badge.label.toLowerCase();
    return `closes ${formatMoment(lot.endTime, LONDON_TIME_ZONE, now, { inSentence: true })}`;
  }
  return `opens ${formatMoment(lot.startTime, LONDON_TIME_ZONE, now, { time: false, inSentence: true })}`;
}

type RowFacts = Pick<
  WatchedLotRowVm,
  "href" | "moment" | "standing" | "figure" | "partnerLink" | "biddingElsewhere" | "ended"
>;

/** The part of a row that depends on LAX running the bidding. */
function laxRow(
  lot: Lot,
  standing: WatchedLotStanding,
  premiumSale: BuyerPremiumSaleTerms | null,
  now: Date,
): RowFacts {
  return {
    href: lotPath(lot),
    moment: momentFor(lot, now),
    standing: STANDING[standing],
    figure: figureFor(lot, standing, premiumSale),
    partnerLink: null,
    biddingElsewhere: false,
    ended: ENDED.has(lot.status),
  };
}

/** The same part for a lot bid on at a partner platform: the sale's facts, never a LAX bid. */
function partnerRow(
  lot: Lot,
  sale: WatchedRowAtgSale,
  now: Date,
  saleHref: ((sale: PartnerSaleLink) => string) | undefined,
): RowFacts {
  const view = watchedAtgLot(lot, sale, now);
  const href = sale.listing === "listed" ? saleHref?.(sale) : undefined;
  return {
    href: view.reachable ? lotPath(lot) : null,
    moment: view.moment,
    standing: view.standing,
    figure: view.figure,
    partnerLink: view.linkLabel && href ? { label: view.linkLabel, href } : null,
    biddingElsewhere: true,
    ended: view.ended,
  };
}

/** Whether a watched lot is over, for Clear ended: the rule its row is grouped by. */
export function isEndedWatchedLot(
  row: { lot: Lot | null; atgSale?: WatchedRowAtgSale },
  now: Date = new Date(),
): boolean {
  if (!row.lot) return false;
  return row.atgSale
    ? watchedAtgLot(row.lot, row.atgSale, now).ended
    : isEndedLotStatus(row.lot.status);
}

/** The watched lots, with where the person stands on each. */
export function buildWatchedLots(input: {
  rows: readonly WatchlistWithLotRow[];
  bids: readonly BidWithLot[];
  userId: string | undefined;
  saleTitleById?: Readonly<Record<string, string>>;
  /** Each sale's buyer's premium, so a sold lot shows the buyer's price like every other surface. */
  premiumBySaleId?: Readonly<Record<string, BuyerPremiumSaleTerms>>;
  /** Where a partner sale's Register and Bid links go. */
  partnerSaleHref?: (sale: PartnerSaleLink) => string;
  /** How each department shows its lots; left out, every lot is a wall work. */
  treatments?: LotMediaTreatmentIndex;
  now?: Date;
}): WatchedLotRowVm[] {
  const now = input.now ?? new Date();
  const bidByLot = new Map(latestBidPerLot(input.bids).map((row) => [row.bid.lotId, row]));
  return input.rows.flatMap((row) => {
    const lot = row.lot;
    if (!lot) return [];
    const myBid = bidByLot.get(lot.id) ?? null;
    const facts = row.atgSale
      ? partnerRow(lot, row.atgSale, now, input.partnerSaleHref)
      : laxRow(
          lot,
          standingOf(lot, myBid ? myBidStatus(myBid, input.userId) : null),
          lot.saleId ? (input.premiumBySaleId?.[lot.saleId] ?? null) : null,
          now,
        );
    return [
      {
        lotId: lot.id,
        title: lot.title,
        image: lot.images[0] ?? null,
        displayStyle: lotMediaTreatment(lot, input.treatments ?? {}).style,
        lotLabel: lot.lotNumber == null ? null : `Lot ${lot.lotNumber}`,
        saleTitle: lot.saleId ? (input.saleTitleById?.[lot.saleId] ?? null) : null,
        ...facts,
        closesAt: lot.endTime.getTime(),
        watchedAt: row.createdAt.getTime(),
        startsAt: lot.startTime.getTime(),
        reminder: null,
      },
    ];
  });
}

export const WATCHED_LOT_SORTS = ["closing", "added"] as const;
export type WatchedLotSort = (typeof WATCHED_LOT_SORTS)[number];

export const WATCHED_LOT_SORT_LABEL: Record<WatchedLotSort, string> = {
  closing: "Closing soonest",
  added: "Recently watched",
};

/**
 * The watched lots after search and sort. Closing soonest puts open lots first, soonest to close,
 * and ended lots last, most recent first.
 */
export function watchedLotsInView(
  rows: readonly WatchedLotRowVm[],
  query: string,
  sort: WatchedLotSort,
): WatchedLotRowVm[] {
  const matches = rows.filter((row) =>
    matchesEveryWord([row.title, row.lotLabel, row.saleTitle], query),
  );
  if (sort === "added") return matches.sort((a, b) => b.watchedAt - a.watchedAt);
  return matches.sort((a, b) =>
    a.ended === b.ended
      ? a.ended
        ? b.closesAt - a.closesAt
        : a.closesAt - b.closesAt
      : a.ended
        ? 1
        : -1,
  );
}

type ReminderRead = {
  lotId: string;
  kind: WatchedLotReminderVm["kind"];
  note: string | null;
  sentAt: string | null;
};

/** Puts each lot's reminder on its row; a reminder already sent no longer shows. */
export function withReminders(
  rows: readonly WatchedLotRowVm[],
  reminders: readonly ReminderRead[],
): WatchedLotRowVm[] {
  const pending = reminders.filter((r) => r.sentAt === null);
  const byLot = new Map(pending.map((r) => [r.lotId, { kind: r.kind, note: r.note }]));
  return rows.map((row) => {
    const reminder = byLot.get(row.lotId) ?? null;
    // One the lot no longer offers is dropped unsent, so the row does not promise it.
    const offered = reminder && isWatchedLotReminderKindOffered(reminder.kind, row);
    return { ...row, reminder: offered ? reminder : null };
  });
}
