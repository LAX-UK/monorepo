import type { AuctionTimingValue } from "./auction-timing.js";
import type {
  BuyerPremiumSchedule,
  BuyerPremiumSlice,
  BuyerPremiumSource,
} from "./buyer-premium.js";

/** Matches DB enum `auction_type` on `lot`. */
export const lotAuctionTypes = ["english", "dutch", "sealed", "buy_it_now"] as const;
export type LotAuctionType = (typeof lotAuctionTypes)[number];

export const lotStatuses = [
  "draft",
  "scheduled",
  "active",
  "ended",
  "cancelled",
  "voided",
] as const;
export type LotStatus = (typeof lotStatuses)[number];

/** A lot in one of these will never be bid on again: sold or passed, withdrawn, or voided at close. */
export const closedLotStatuses = [
  "ended",
  "cancelled",
  "voided",
] as const satisfies readonly LotStatus[];

export function isClosedLotStatus(status: LotStatus): boolean {
  return (closedLotStatuses as readonly LotStatus[]).includes(status);
}

/** Card/list projection of a lot — omits heavy catalogue fields. */
export type LotSummary = {
  id: string;
  saleId: string | null;
  lotNumber: number | null;
  title: string;
  status: LotStatus;
  currentPrice: string;
  startingPrice: string;
  auctionType: LotAuctionType;
  medium: string | null;
  startTime: Date;
  endTime: Date;
  /** The zone of the lot's sale, which its times are quoted in. Absent for a lot with no sale. */
  timeZone?: string;
  images: string[];
  /** Measured size and blur preview per picture, aligned with `images`; absent when none is measured. */
  imageAssets?: import("./gallery.js").GalleryImage[];
  categoryIds?: string[];
  /** Estimate only on list rows; full marketing JSON lives on lot detail. */
  marketingDetails: LotMarketingDetails;
  /** Present on ended list rows when the hammer sold (buyer id stays on detail only). */
  hasWinner?: boolean;
  /** Present on ended list rows whose result is still open: ended, with no result to show yet. */
  resultPending?: boolean;
  /** Present on sold list rows: hammer, buyer's premium and total, computed on the server. */
  checkoutPricing?: Lot["checkoutPricing"];
  /** Lot of a sale run on ATG (see `Lot`): cards say where it is bid on, never a LAX price. */
  atgSaleState?: Lot["atgSaleState"];
  /** Lot of an in-room-only sale (see `Lot`): cards never offer a web bid on it. */
  inRoomOnly?: Lot["inRoomOnly"];
  atgClosed?: Lot["atgClosed"];
  atgSold?: Lot["atgSold"];
  atgHammerPrice?: Lot["atgHammerPrice"];
};

/** Optional marketing / catalog enrichment (stored as JSON on `lot`). */
export type LotMarketingDetails = {
  estimate?: { low: string; high: string; currency: string };
  conditionReport?: {
    summary?: string;
    details?: string;
    downloadUrl?: string;
  };
  provenance?: { period?: string; note: string }[];
  /** Parallel alts for `images[index]` when provided */
  imageAlts?: (string | undefined)[];
  /** Optional exhibition history (authoring via marketing JSON; no column migration). */
  exhibitions?: { year?: string; venue: string; note?: string }[];
  /** Optional per-lot artist blurb; falls back to public profile when added later. */
  artistNote?: string;
};

export type Lot = {
  id: string;
  saleId: string | null;
  lotNumber: number | null;
  /** Transitional compatibility only; new API mappers do not emit this field. */
  sellerId?: string;
  sellerLegalEntityId?: string | undefined;
  /** artist registry FK */
  artistId?: string | null;
  /** gates publish when artist is pending */
  artistReviewRequired?: boolean;
  title: string;
  description: string | null;
  /** Physical / catalog medium (e.g. oil on canvas). */
  medium: string | null;
  /** Display dimensions (e.g. 180 x 140 cm). */
  dimensions: string | null;
  /** True when the photograph shows the work in its frame, so its size is the framed size. */
  photoIncludesFrame?: boolean;
  /** Framed size in centimetres, when the work is sold framed. */
  framedWidthCm?: number | null;
  framedHeightCm?: number | null;
  images: string[];
  /** Enriched metadata (width/height/blur) aligned with `images` when available. */
  imageAssets?: import("./gallery.js").GalleryImage[];
  categoryIds?: string[];
  /** @deprecated Use categoryIds[0] while legacy web surfaces are migrated. */
  categoryId: string;
  auctionType: LotAuctionType;
  startingPrice: string;
  reservePrice: string | null;
  buyNowPrice: string | null;
  currentPrice: string;
  /**
   * The lot's own buyer's premium ("0.20" for 20%), set only when staff override the sale's.
   * `null` means the lot uses its sale's premium (see `resolveBuyerPremium`).
   */
  buyerPremiumRate: string | null;
  /**
   * When present, server-computed hammer / premium / total in **major currency** (e.g. GBP)
   * using `resolveBuyerPremium` (lot override, else the sale's bands, else the sale's flat rate).
   * Used by dashboard portfolio, checkout, and any client that must not duplicate premium math.
   */
  checkoutPricing?: {
    hammerMajor: string;
    premiumMajor: string;
    totalMajor: string;
    policyId: string;
    /** Discriminant — avoids string-parsing on consumers. `tiered` is a banded premium. */
    kind: "flat" | "tiered";
    /** The premium that applies and where it came from; absent on figures read from an invoice. */
    premium?: {
      source: BuyerPremiumSource;
      schedule: BuyerPremiumSchedule;
      breakdown: BuyerPremiumSlice[];
    };
    /**
     * The buyer's premium line as the stored invoice names it, e.g. "Buyer's premium (15% of
     * £500,000 + 10% of £100,000)"; present only on figures read from the buyer's own invoice.
     */
    premiumLabel?: string;
  };
  /** Minimum raise over current price (English / buy-it-now paths). */
  minBidIncrement: string;
  /** Staff toggle: buyers may set proxy auto-bid on this lot. */
  autoBidEnabled?: boolean;
  /** Floor for buyer-chosen auto-bid step (defaults to minBidIncrement). */
  autoBidStepMin?: string | null;
  /** Ceiling for buyer-chosen auto-bid step. */
  autoBidStepMax?: string | null;
  /** Allowed step values when staff restrict choices (e.g. [10, 25, 50]). */
  autoBidStepPresets?: number[] | null;
  /** Amount subtracted from current price each Dutch interval (optional; derived if null). */
  dutchDecrementAmount: string | null;
  dutchDecrementIntervalMs: number;
  dutchLastDecrementAt: Date | null;
  startTime: Date;
  endTime: Date;
  /** Set when a late bid extended the close; null while the lot has kept its scheduled end. */
  extendedUntil?: Date | null;
  status: LotStatus;
  /** populated when status is voided. */
  voidedReason?: string | null;
  /** seller entity archived while lot was draft/scheduled. */
  archivedSeller?: boolean;
  winnerId: string | null;
  /** Present on list rows derived from summaries — sold outcome without exposing buyer id. */
  hasWinner?: boolean;
  /**
   * Public reads of an ended lot whose winner did not pay and whose result is still open: it has
   * ended, with no buyer and no price yet. Never set on a staff read.
   */
  resultPending?: boolean;
  /** Public reads of a sale that ended on ATG: whether this lot sold there. */
  atgSold?: boolean;
  /** Public reads of a lot in an ATG-run sale: ATG has reported this lot ended. */
  atgClosed?: boolean;
  /** Public reads of a sale that ended on ATG: the hammer of a lot that sold there ("9200.00"). */
  atgHammerPrice?: string;
  /** Public lot lists: set when the parent sale is selling (or sold) on ATG. */
  atgSaleState?: "live" | "ended";
  /**
   * Public lot lists: set when the parent sale is in-room only, whose lots take no web bid. Lists
   * that draw lots without their sale (search, home, artists, departments) read it so a card
   * never offers a bid there.
   */
  inRoomOnly?: true;
  /** winner's acting legal entity at win time */
  buyerLegalEntityId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  marketingDetails: LotMarketingDetails;
  deletedAt?: Date | null;
  deletedByUserId?: string | null;
};

/**
 * A lot as the API sends it: the domain lot plus the time zone of its sale, which its times are
 * quoted in. Absent for a lot with no sale. The zone belongs to the sale; the lot never stores it.
 */
export type WithSaleZone<T> = T & { timeZone?: string };

/** A domain lot as the API sends it. */
export type LotWithSaleZone = WithSaleZone<Lot>;

/** Bidder/marketing lot detail — reserve amount withheld; met/not-met only. */
export type PublicLotView = Omit<Lot, "reservePrice"> & {
  hasReserve: boolean;
  reserveMet: boolean | null;
};

/**
 * A withdrawn lot as the public reads it: who and what it was, so a catalogue keeps its
 * numbering, and nothing about its sale. No price, estimate, timing, bidding or winner.
 */
export type WithdrawnLotView = Pick<
  Lot,
  | "id"
  | "saleId"
  | "lotNumber"
  | "title"
  | "description"
  | "medium"
  | "dimensions"
  | "images"
  | "imageAssets"
  | "artistId"
  | "categoryId"
  | "categoryIds"
  | "auctionType"
> & {
  /** The public word for a cancelled lot. */
  status: "withdrawn";
};

/** Lot timing as received over the wire or after RSC serialization. */
export type LotTimingValue = AuctionTimingValue;

/** Raw lot fields consumed by timing normalizers. */
export type LotTimingSource = {
  status: LotStatus;
  startTime: LotTimingValue;
  endTime: LotTimingValue;
};

/** Normalized ISO timing for catalogue cards, badges, and timers. */
export type LotCardTimingVM = {
  status: LotStatus;
  startTime: string | null;
  endTime: string | null;
};

/** Catalogue lot with timing normalized once at the VM boundary — safe for client render. */
export type CatalogLotVM = Omit<Lot, "startTime" | "endTime"> &
  LotCardTimingVM & {
    /** The alt text of each of the lot's pictures, written on the server (`artworkImageAlts`). */
    imageAlts: string[];
  };

/** Wire/RSC lot payload — date fields may be ISO strings or null. */
export type SerializedLot = Omit<
  Lot,
  "startTime" | "endTime" | "createdAt" | "updatedAt" | "dutchLastDecrementAt"
> & {
  startTime: LotTimingValue;
  endTime: LotTimingValue;
  createdAt: LotTimingValue;
  updatedAt: LotTimingValue;
  dutchLastDecrementAt: LotTimingValue;
};

export type CreateLotInput = {
  title: string;
  description?: string | undefined;
  medium?: string | undefined;
  dimensions?: string | undefined;
  photoIncludesFrame?: boolean | undefined;
  framedWidthCm?: number | null | undefined;
  framedHeightCm?: number | null | undefined;
  images?: string[] | undefined;
  sellerLegalEntityId?: string | undefined;
  /** Artist registry FK. Pass `null` to clear an existing attribution; pass a
   * uuid to attach. Admin-only via the route layer. */
  artistId?: string | null | undefined;
  /**
   * The artwork register record this lot offers. Set only by the move from lax.art; never taken
   * from a request body.
   */
  artworkRegisterId?: string | undefined;
  categoryIds?: string[];
  /** @deprecated Prefer categoryIds. Accepted during the migration window. */
  categoryId?: string | undefined;
  auctionType: LotAuctionType;
  startingPrice: string;
  reservePrice?: string | undefined;
  buyNowPrice?: string | undefined;
  /** The lot's own premium; left out (or `null`), the lot uses its sale's premium. */
  buyerPremiumRate?: string | null | undefined;
  minBidIncrement?: string | undefined;
  autoBidEnabled?: boolean | undefined;
  autoBidStepMin?: string | undefined;
  autoBidStepMax?: string | undefined;
  autoBidStepPresets?: number[] | null | undefined;
  dutchDecrementAmount?: string | undefined;
  dutchDecrementIntervalMs?: number | undefined;
  startTime: Date;
  endTime: Date;
  saleId?: string | null | undefined;
  lotNumber?: number | null | undefined;
  marketingDetails?: LotMarketingDetails | undefined;
};
