import type { AtgSalePill } from "@/lib/catalog/atg-public-copy";
import type { LotCardLineModel } from "@/lib/lot-card/lot-card-line";
import type { MediaPreview } from "@/lib/media/lot-image-preview";
import type { StreamPresentation } from "@/lib/sale-stream-policy";
import type { DepartmentDisplayStyle } from "@auction/domain";
import type { ViewerSlide } from "@auction/marketing-ui/artwork-viewer";
import type { LotCardTimingVM, Sale, SaleDayMedia } from "@auction/types";

/** View-models for the saleroom page (ISP).
 * These types are intentionally small and opinionated toward rendering; mappers in
 * `mappers.ts` are the only place raw `Sale` / `Lot` types are read (DIP).
 */

export type SaleHeroVM = {
  id: string;
  title: string;
  /** One line of fact under the title, set by staff; null when none. */
  subtitle: string | null;
  coverImage: string | null;
  startEndLabel: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  /** ISO 8601 start of bidding — drives the hero "Opens in" countdown. */
  startTime: string | null;
  /** ISO 8601 end of bidding — drives the hero "Closes in" countdown. */
  endTime: string | null;
  isLive: boolean;
  /** An ATG-run sale whose lots are open, closing or closed: its pill, in place of the status. */
  statePill?: AtgSalePill;
  /** A sale run on ATG whose pill does not name the platform: the "Bidding on ATG" chip's words. */
  platformMarker?: string;
  /**
   * A sale run on ATG: bids, clocks and live counts are on the partner's site, so the hero shows no
   * "Opens in", "Closes in" or live count, only how many lots the sale has.
   */
  external?: { lotsLabel: string | null };
  shareUrl: string;
  itemsLabel: string;
  /** Lots the sale offers, withdrawn ones left out. */
  lotCount: number;
  /** "1 withdrawn", when some are. */
  withdrawnNote?: string | null;
  /** The sale's format in words: "Online", "In the room" or "In the room and online". */
  formatLabel: string;
  /** Where it happens; null for an online sale, whose format says so. */
  placeLabel: string | null;
  /** The one time line: date range and start time, e.g. "29 Oct – 3 Nov 2026 · 21:00 GMT". */
  dateLine: string;
  /** The zone the sale quotes its times in; the visitor's own time is shown against it. */
  timeZone: string;
  /** ISO instant the preview opens, for a scheduled sale that has one. */
  previewOpensIso: string | null;
  /** Relative time until preview opens when `previewStartTime` is set (Figma: left detail cell).
   */
  registrationClosesShort: string | null;
  /** Relative time until bidding opens — scheduled sales only (live state is in the meta row). */
  biddingStartsShort: string | null;
  /** Shown in the left bordered cell when `registrationClosesShort` is the preview value. */
  leftColumnLabel: "Preview opens" | null;
  /** Sidebar label for `biddingStartsShort` — scheduled sales only. */
  rightColumnLabel: "Bidding starts" | null;
  /** The sale's count of lots open for bidding now, counted by the API for the whole sale. When
   * present and the sale is live, the hero kicker reads "· {n} open lots"; when omitted (count
   * unknown, never zero) the kicker says nothing of it.
   */
  liveLotsCount?: number;
  /** Optional aggregated estimate total for the sale (e.g. "£8.4M"). When
   * present the third hero stat becomes "Est. Total"; absent leaves the
   * existing "Format" stat in place.
   */
  estimatedTotalLabel?: string;
  /** Masked registered bidder count when API provides it. */
  registeredBidderCount?: number;
  deliveryMode: Sale["deliveryMode"];
  /** The sale's saleroom session is live or paused. */
  inRoomNow?: boolean;
};

export type SaleLotCardVM = {
  /**
   * Drawn from the cached page with no bid state (CO-7): the price line, status, close and result
   * are placeholders until the browser's live read fills them.
   */
  pending?: true;
  id: string;
  href: string;
  lotNumber?: number | null;
  lotLabel: string | null;
  title: string;
  imageUrl: string | null;
  /** The first picture's stored preview and main colour, drawn under it while it loads; empty when none. */
  imagePreview?: MediaPreview;
  imageAlt: string;
  /** How the lot's department shows its picture on a card. */
  displayStyle: DepartmentDisplayStyle;
  /** Raw estimate value line (e.g. "$1,200,000") for the Estimate column. */
  estimateValue: string | null;
  currentBidLabel: string;
  currentBidValue: string;
  /** The price and clock line a card prints: the lot page's own words for the lot's lifecycle. */
  cardLine: LotCardLineModel;
  /** A lot run on ATG whose bidding has closed: no Watch. */
  watchClosed?: true;
  /** Public lot payloads omit bid count; keep null until the API adds it. */
  bidsCountLabel: string | null;
  closingLabel: string | null;
  /** Short relative phrase e.g. "2 days" / "Soon".
   * For scheduled lots this is relative to `startTime` (opens-in);
   * for active lots it is relative to `endTime` (closes-in).
   */
  closingShort: string | null;
  isLive: boolean;
  viewerOwnsLot: boolean;
  /** Secondary line under title: artist if known, else medium, else null. */
  artistOrMedium: string | null;
  /** Initial watch state for the Follow control. */
  viewerIsWatching: boolean;
  /** When saleroom session is live and this lot is on the block. */
  isOnBlock?: boolean;
  /** When saleroom session is live and this lot is next in the run order. */
  isUpNext?: boolean;
  /** Drives Sold vs Unsold when status is `ended`. */
  winnerId?: string | null | undefined;
  hasWinner?: boolean;
  /** Ended with the result not final yet: the badge says Ended. */
  resultPending?: boolean;
  /** The zone of the lot's sale, which its times are quoted in. */
  timeZone?: string;
} & LotCardTimingVM;

export type RelatedSaleVM = {
  id: string;
  href: string;
  title: string;
  kindLabel: string;
  dateLabel: string;
  itemsLabel: string;
  imageUrl: string | null;
  coverImageAlt: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  deliveryMode: import("@auction/types").SaleDeliveryMode;
  isLive: boolean;
  startsSoon: boolean;
  countdownEndIso: string | null;
  locationLabel: string | null;
  /** Uppercased date line for related row header (alias of dateLabel for Figma). */
  dateLine: string;
};

/** Overview tab: all salient sale fields for the read-only marketing panel. */
export type SaleOverviewVM = {
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  description: string | null;
  startLabel: string;
  endLabel: string;
  previewLabel: string | null;
  formatLabel: string;
  /** The premium the sale's lots charge, in words: "15% up to £500,000, then 10% on the part above". */
  buyerPremiumLabel: string;
  categoryLabel: string | null;
  categoryLabels: string[];
  tags: string[];
  streamUrl: string | null;
  /** Whether the sale page should render the stream (includes recording for ended sales). */
  showSalePageStream: boolean;
  /** Full copy/label bundle; null when showSalePageStream is false. */
  streamPresentation: StreamPresentation | null;
  saleTitle: string;
  streamPosterUrl: string | null;
  terms: string | null;
  /** Onsite event location (venue name, address, optional map link). */
  locationName: string | null;
  locationAddress: string | null;
  locationMapUrl: string | null;
  /** Lines of the formatted postal address (preferring structured fields). */
  locationAddressLines: string[];
  /** Resolved Google Maps URL (custom override, else generated from address). */
  resolvedMapUrl: string | null;
  /** Google Maps embed URL for click-to-load preview (no API key). */
  locationEmbedUrl: string | null;
  showLocation: boolean;
};

/** View-model for the auction-day media gallery section (ended onsite/hybrid only). */
export type DayGalleryVM = {
  saleTitle: string;
  /** Resolved media items — photos and/or video clips in presentation order. */
  items: SaleDayMedia[];
  /** The same items as the full-screen viewer draws them, built on the server. */
  slides: ViewerSlide[];
};

/** View-model for a single curated press/news item. */
export type PressCoverageVM = {
  url: string;
  headline: string;
  outletName: string;
  /** Hostname extracted from the URL, e.g. "dailymail.co.uk". */
  domain: string;
  /** Human-readable date string, e.g. "14 Jun 2026". Null when publishedAt absent. */
  dateLabel: string | null;
  /** ISO date (YYYY-MM-DD) for `<time dateTime>`. */
  publishedAt: string | null;
  excerpt: string | null;
  mentionType: import("@auction/types").SalePressMentionType | null;
  /** Article preview image when resolved from the source URL. */
  imageUrl: string | null;
};
