import type { AuctionTimingValue } from "./auction-timing.js";
import type { BuyerPremiumTier } from "./buyer-premium.js";
import type { GalleryImage } from "./gallery.js";
import type { SaleCoverSlotAssets, SaleCoverSlots } from "./sale-cover.js";
import type { AtgDistribution, AtgOwnershipState } from "./selling-platform.js";

export const saleStatuses = ["draft", "scheduled", "active", "ended", "cancelled"] as const;
export type SaleStatus = (typeof saleStatuses)[number];

/** Media type discriminator for auction-day items. Absent → treated as "image" for backwards compat. */
export type SaleDayMediaType = "image" | "video";

/**
 * Storage form for a single auction-day image.
 * `mediaType` is optional and defaults to "image" when absent for backwards compatibility.
 */
export type SaleDayPhotoRef = {
  mediaType?: "image";
  key: string;
  caption?: string;
  alt?: string;
};

/**
 * Storage form for a single auction-day video clip.
 * `posterKey` is an optional storage key for a thumbnail/poster image.
 */
export type SaleDayVideoRef = {
  mediaType: "video";
  key: string;
  caption?: string;
  posterKey?: string;
};

/** Storage form for either an auction-day photo or video. */
export type SaleDayMediaRef = SaleDayPhotoRef | SaleDayVideoRef;

// ─── Press coverage ──────────────────────────────────────────────────────────

export type SalePressMentionType = "feature" | "interview" | "quote" | "roundup";

/**
 * Storage form for a single press coverage item (curated external link).
 * `imageUrl` is populated server-side from the article's Open Graph preview when available.
 */
export type SalePressRef = {
  url: string;
  headline: string;
  outletName: string;
  /** ISO date string YYYY-MM-DD. */
  publishedAt?: string;
  /** Short pull-quote or excerpt (max 280 chars). */
  excerpt?: string;
  mentionType?: SalePressMentionType;
  /** Resolved preview image URL (typically og:image). */
  imageUrl?: string;
};

/** Resolved/public form — structurally identical to SalePressRef (no enrichment). */
export type SalePressItem = SalePressRef;

/** Resolved/public form: enriched GalleryImage merged with caption and media type. */
export type SaleDayPhoto = GalleryImage & {
  mediaType: "image";
  caption?: string;
};

/** Resolved/public form for an auction-day video clip. */
export type SaleDayVideo = {
  mediaType: "video";
  src: string;
  posterSrc?: string;
  caption?: string;
  width?: number;
  height?: number;
};

/** Resolved/public form: photo or video. */
export type SaleDayMedia = SaleDayPhoto | SaleDayVideo;

export const saleDeliveryModes = ["online", "onsite", "hybrid"] as const;
export type SaleDeliveryMode = (typeof saleDeliveryModes)[number];

export const saleHeroPresentations = ["cover", "video"] as const;
export type SaleHeroPresentation = (typeof saleHeroPresentations)[number];

export type Sale = {
  id: string;
  title: string;
  description: string | null;
  coverImages: string[];
  /** Enriched metadata (width/height/blur) aligned with `coverImages` when available. */
  coverImageAssets?: GalleryImage[];
  /** Named cover slots as stored. Read through `resolveCoverSlots` to include the legacy array. */
  coverSlots?: SaleCoverSlots;
  /** Cover slots with resolved URLs and the measured text-over-image settings. Added by the API. */
  coverSlotAssets?: SaleCoverSlotAssets;
  /** One line of fact shown under the title on the home cover. */
  subtitle?: string | null;
  /** Lots staff chose to lead with, in order (up to 12). */
  featuredLotIds?: string[];
  /** Internal test sale: hidden from every public surface and never announced. */
  isTest?: boolean;
  /** Position (1 to 3) among the sales pinned to the home page, or null when not pinned. */
  homePinOrder?: number | null;
  /** Last day to consign to the next sale. */
  consignmentDeadline?: SaleTimingValue | null;
  /** Auction-day event photos and videos (raw refs). Only set for onsite/hybrid. */
  dayImages?: SaleDayMediaRef[];
  /** Enriched/resolved auction-day media. Populated by the API after media enrichment. */
  dayImageAssets?: SaleDayMedia[];
  /** Curated external press/news links. Visible publicly as soon as any items are added. */
  pressCoverage?: SalePressRef[];
  categoryIds?: string[];
  /** @deprecated Use categoryIds[0] while legacy web surfaces are migrated. */
  categoryId: string | null;
  deliveryMode: SaleDeliveryMode;
  /**
   * Hybrid only: when true, online web bids are allowed before clerk Go Live.
   * Default false = gated behind saleroom session + on-block lot.
   */
  allowOnlineBidsBeforeGoLive: boolean;
  streamUrl: string | null;
  /** Homepage hero: cover image rotator (default) or marketing video embed. */
  heroPresentation: SaleHeroPresentation;
  heroVideoUrl: string | null;
  /** Onsite venue name (free-form). */
  locationName: string | null;
  /** Free-form single-line/multi-line address used for fallback display and
   * older records. Newer onsite sales prefer the structured address fields
   * below; UI should fall back to this string when those are missing.
   */
  locationAddress: string | null;
  /** Optional explicit map URL (Google Maps, etc.) for onsite events. */
  locationMapUrl: string | null;
  /** Structured UK-friendly address line 1 (street + number). */
  locationAddressLine1: string | null;
  /** Structured UK-friendly address line 2 (apartment, building, etc.). */
  locationAddressLine2: string | null;
  /** City / town / post town. */
  locationCity: string | null;
  /** County (UK) or region/state. */
  locationCounty: string | null;
  /** Normalized postcode (UK postcodes are stored uppercased and spaced). */
  locationPostcode: string | null;
  /** ISO country name (defaults to "United Kingdom" in admin UX). */
  locationCountry: string | null;
  /** Reusable venue reference for onsite sales; location fields remain the publish snapshot. */
  venueId?: string | null;
  /**
   * IANA zone the sale quotes its times in, e.g. "Europe/London". Every moment is still an
   * instant; this names how the official time is written. Fixed once the sale is published.
   */
  timeZone: string;
  /** When the sale first left draft; null until then. The time zone is fixed from this moment. */
  firstPublishedAt?: Date | null;
  status: SaleStatus;
  /**
   * Set on public list reads of an active room or hybrid sale whose saleroom session is live or
   * paused: the sale is running in the room, and its lots stay open past their planned close.
   */
  inRoomNow?: boolean;
  /** Set on public reads of draft sales (the only status ATG can own). */
  sellingPlatform?: AtgOwnershipState;
  /** With `sellingPlatform: "atg"`: whether bidding is open or closed on the White Label. */
  atgAuctionState?: "live" | "ended";
  /** With `sellingPlatform: "atg"`: a `private_test` auction is not shown on the public catalogue. */
  atgDistribution?: AtgDistribution;
  /** With `sellingPlatform: "atg"`: ATG has reported every lot ended, whether or not staff have closed the auction. */
  atgBiddingClosed?: boolean;
  /** With `sellingPlatform: "atg"`: lots sent to ATG, and how many of them sold (known once ended). */
  atgLotCount?: number;
  atgSoldLotCount?: number;
  /** With `sellingPlatform: "atg"`: the sale's page on LAX Auctions, when staff have entered it. */
  atgWhiteLabelUrl?: string;
  /** With `sellingPlatform: "atg"`: the sale's page on the-saleroom, when staff have added it. */
  atgSaleroomUrl?: string;
  /**
   * With `sellingPlatform: "atg"`: the flat buyer's premium ("0.10") the sale's charges line may
   * print. Left out when the sale has bands, or while ATG may not hold the current rate.
   */
  atgBuyerPremiumRate?: string;
  startTime: Date;
  endTime: Date;
  previewStartTime: Date | null;
  /** The sale's flat premium ("0.25"); used only when the sale has no bands. */
  buyerPremiumRate: string;
  /**
   * The sale's premium bands, charged slice by slice. When present and non-empty they apply to
   * every lot without its own premium, and `buyerPremiumRate` is not used. New sales get the
   * standard bands (`STANDARD_BUYER_PREMIUM_BANDS`). See `docs/runbooks/buyer-premium-tiers.md`.
   */
  buyerPremiumTiers: BuyerPremiumTier[] | null;
  terms: string | null;
  /** Transitional compatibility only; new API mappers do not emit this field. */
  createdBy?: string;
  createdByLegalEntityId?: string | undefined;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  deletedByUserId?: string | null;
};

/** Sale timing as received over the wire or after RSC serialization. */
export type SaleTimingValue = AuctionTimingValue;

/** Raw sale fields consumed by timing normalizers. */
export type SaleTimingSource = {
  status: SaleStatus;
  startTime: SaleTimingValue;
  endTime: SaleTimingValue;
};

/** Normalized ISO timing for sale cards, heroes, and countdowns. */
export type SaleCardTimingVM = {
  status: SaleStatus;
  startTime: string | null;
  endTime: string | null;
};

/** Wire/RSC sale payload — date fields may be ISO strings or null. */
export type SerializedSale = Omit<
  Sale,
  "startTime" | "endTime" | "previewStartTime" | "createdAt" | "updatedAt"
> & {
  startTime: SaleTimingValue;
  endTime: SaleTimingValue;
  previewStartTime: SaleTimingValue;
  createdAt: SaleTimingValue;
  updatedAt: SaleTimingValue;
};

export type CreateSaleInput = {
  title: string;
  description?: string | undefined;
  coverImages?: string[] | undefined;
  /** Optional theme categories (marketing + defaults for nested lots in admin). */
  categoryIds?: string[] | undefined;
  /** @deprecated Prefer categoryIds. Accepted during the migration window. */
  categoryId?: string | undefined;
  deliveryMode?: SaleDeliveryMode | undefined;
  allowOnlineBidsBeforeGoLive?: boolean | undefined;
  /** Test sale: hidden from the public and never announced. */
  isTest?: boolean | undefined;
  streamUrl?: string | null | undefined;
  heroPresentation?: SaleHeroPresentation | undefined;
  heroVideoUrl?: string | null | undefined;
  locationName?: string | null | undefined;
  locationAddress?: string | null | undefined;
  locationMapUrl?: string | null | undefined;
  locationAddressLine1?: string | null | undefined;
  locationAddressLine2?: string | null | undefined;
  locationCity?: string | null | undefined;
  locationCounty?: string | null | undefined;
  locationPostcode?: string | null | undefined;
  locationCountry?: string | null | undefined;
  venueId?: string | null | undefined;
  /** IANA zone the sale quotes its times in; defaults to Europe/London. */
  timeZone?: string | undefined;
  startTime: Date;
  endTime: Date;
  previewStartTime?: Date | undefined;
  buyerPremiumRate?: string | undefined;
  buyerPremiumTiers?: BuyerPremiumTier[] | null | undefined;
  terms?: string | undefined;
  createdByLegalEntityId?: string | undefined;
  /** Auction-day event photos/videos to persist (only accepted for ended onsite/hybrid sales). */
  dayImages?: SaleDayMediaRef[] | undefined;
  /** Curated press/news links (accepted for all sale statuses and delivery modes). */
  pressCoverage?: SalePressRef[] | undefined;
};
