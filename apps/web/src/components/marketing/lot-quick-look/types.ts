import type { LotCardBidSale, LotCardRegisterStep } from "@/lib/lot-card/lot-card-bid-action";
import type { LotStatus } from "@auction/types";

/**
 * The raw figures the lot page's price block is built from. Where a source knows them the quick
 * look draws the page's own headline and facts; where it knows only printed text it falls back to
 * the labels and values it was given.
 */
export type LotQuickLookPriceFacts = {
  starting: string;
  current: string;
  estimate: { low: string; high: string } | null;
  /** Bids placed; `null` when the source does not know, so no count is stated. */
  bidCount: number | null;
  /** The next valid bid while bidding is open. */
  nextBid: string | null;
  /** ISO 4217 code the amounts are in. */
  currency?: string;
};

/** Minimal lot preview contract for the quick-look modal (card-agnostic). */
export type LotQuickLookVM = {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  imageAlt: string;
  status: LotStatus;
  startTime?: string;
  endTime?: string;
  lotLabel?: string | null;
  estimateLabel?: string;
  estimateValue?: string;
  currentBidLabel?: string;
  currentBidValue?: string;
  medium?: string | null;
  images?: string[];
  dimensions?: string | null;
  minNextBidLabel?: string;
  minNextBidValue?: string;
  buyersPremiumHint?: string;
  /** Raw price figures, when the source has them; see {@link LotQuickLookPriceFacts}. */
  price?: LotQuickLookPriceFacts;
  /** An ended lot's result, as the lot's own payload gives it: true sold, false passed. */
  hasWinner?: boolean;
  /** An ended lot whose result is still open: no result to show yet. */
  resultPending?: true;
  /** A lot of an in-room-only sale: never offered a web Bid. */
  inRoom?: true;
  /** A lot run on ATG: no Bid and no Watch here; those are on LAX Auctions. */
  external?: true;
};

export type LotQuickLookOpenOptions = {
  deck?: LotQuickLookVM[];
  deckIndex?: number;
  /** Context label e.g. "More from this sale" */
  deckSourceLabel?: string;
  isAuthenticated: boolean;
  watchedLotIds: readonly string[];
  loginNextPath?: string;
  /** The lot's sale, when the opener knows it, so the main action can name register / advance bid. */
  bidSale?: LotCardBidSale | null;
  /** The sale page's register step for this viewer, as its hero words it. */
  registerStep?: LotCardRegisterStep | null;
  /** The opener's card offers no bid action at all (the viewer cannot take part); so does this. */
  bidOffered?: boolean;
};

export type LotQuickLookSession = {
  vm: LotQuickLookVM;
  options: LotQuickLookOpenOptions;
  deckIndex: number;
};

export function isLotQuickLookBiddable(status: LotStatus): boolean {
  return status === "active";
}
