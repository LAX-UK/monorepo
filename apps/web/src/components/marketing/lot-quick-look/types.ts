import type { LotCardBidSale, LotCardBidViewer } from "@/lib/lot-card/lot-card-bid-action";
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
  /** ISO 4217 code bids and charges are in: always the lot's charge currency (`lotChargeCurrency`). */
  chargeCurrency: string;
  /** ISO 4217 code the catalogue gives the estimate in; only the estimate keeps its own currency. */
  estimateCurrency?: string;
  /** A sold lot's buyer's price (hammer plus premium), as the card states it; absent if unknown. */
  soldForWithPremium?: string;
};

/** Minimal lot preview contract for the quick-look modal (card-agnostic). */
export type LotQuickLookVM = {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  /** Who made the work, when the source names them; named in the full-screen viewer's caption. */
  artist?: string;
  imageUrl: string | null;
  imageAlt: string;
  /** The alt text of each picture in `images`, for the full-screen viewer; one per picture. */
  imageAlts?: string[];
  /** The lot's status; a placeholder while `pending`, so never stated then. */
  status: LotStatus;
  /**
   * The source had no real status yet (a card drawn from the cached page, a rail card before its
   * live read): no badge, price figures or action are shown until the lot's own read answers.
   */
  pending?: true;
  startTime?: string;
  endTime?: string;
  /** The lot's sale zone, which its times are quoted in; London when the source has none. */
  timeZone?: string;
  lotLabel?: string | null;
  estimateLabel?: string;
  estimateValue?: string;
  currentBidLabel?: string;
  currentBidValue?: string;
  /** The bid line names the partner's site ("On ATG"), so it carries the outbound arrow. */
  currentBidOutbound?: true;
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
  /** A lot run on ATG: no Bid here; bidding is on ATG. */
  external?: true;
  /** A lot run on ATG whose bidding has closed: no Watch either. */
  watchClosed?: true;
};

export type LotQuickLookOpenOptions = {
  deck?: LotQuickLookVM[];
  deckIndex?: number;
  /** Context label e.g. "More from this sale" */
  deckSourceLabel?: string;
  /**
   * The opener is a list of results (search, a sale's catalogue): closing says "Back to results".
   * Other openers (home, a lot page's rails) are not, so closing says "Back".
   */
  fromResults?: true;
  isAuthenticated: boolean;
  watchedLotIds: readonly string[];
  loginNextPath?: string;
  /** The lot's sale, when the opener knows it, so the main action can name register / advance bid. */
  bidSale?: LotCardBidSale | null;
  /**
   * Who is bidding, as the sale page's viewer read has it: `null` while that read is pending (no
   * main action is drawn yet, as on the card), a viewer once it answers. Left out by openers that
   * have no viewer read: the quick look then treats the viewer as signed in or out with no
   * register step.
   */
  bidViewer?: LotCardBidViewer;
  /** The opener's card offers no bid action at all (the viewer cannot take part); so does this. */
  bidOffered?: boolean;
};

/** The options a viewer read can change while a quick look is already open. */
export type LotQuickLookLiveOptions = Pick<
  LotQuickLookOpenOptions,
  "bidViewer" | "bidOffered" | "isAuthenticated" | "watchedLotIds"
>;

export type LotQuickLookSession = {
  vm: LotQuickLookVM;
  options: LotQuickLookOpenOptions;
  deckIndex: number;
};

export function isLotQuickLookBiddable(status: LotStatus): boolean {
  return status === "active";
}
