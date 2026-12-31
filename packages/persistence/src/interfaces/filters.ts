import type { StaffSaleBucket } from "@auction/domain";
import type { LotStatus, Sale, SaleStatus } from "@auction/types";

export type ListLotsSort =
  | "createdDesc"
  | "endingAsc"
  | "hammerDesc"
  | "endedDesc"
  /** Seller display name A–Z (joins user; stable tie-break on endTime desc). */
  | "sellerAsc";

export type ListLotsFilter = {
  status?: LotStatus | undefined;
  statuses?: LotStatus[] | undefined;
  categoryId?: string | undefined;
  categoryIds?: string[] | undefined;
  sellerLegalEntityId?: string | undefined;
  /** Exactly these lots (the other filters still apply). */
  ids?: string[] | undefined;
  winnerId?: string | undefined;
  /** Lots won on behalf of this legal entity, whichever member placed the winning bid. */
  buyerLegalEntityId?: string | undefined;
  saleId?: string | undefined;
  /** Filter to lots whose `artist_id` FK matches. Used by the admin artist
   * edit page ("Lots by this artist" panel) and the public artist detail rail. */
  artistId?: string | undefined;
  /** Restrict lots whose endTime falls in this calendar year (UTC). */
  endYear?: number | undefined;
  /** Active lots ending within N hours from now (catalogue urgency filter). */
  endingWithinHours?: number | undefined;
  /**
   * Staff lists: read the status filters as staff see them, at this time. A draft lot sent to ATG,
   * in a sale ATG owns, takes its status from that sale (`atgLotStaffState`), not from its stored
   * draft status.
   */
  staffNow?: Date | undefined;
  /** When true, only lots on public parent sales (standalone lots allowed). */
  requirePublicParentSale?: boolean | undefined;
  /** Case-insensitive substring match on title (public catalogue search). */
  search?: string | undefined;
  /** When true, only lots with no images (draft triage). */
  needsPhotos?: boolean | undefined;
  /** When false, skip CDN URL resolution (staff list views). */
  resolveImages?: boolean | undefined;
  limit: number;
  offset: number;
  sort?: ListLotsSort | undefined;
};

/**
 * The sale list orders: by when the sale was added, by start and by end, each in both directions
 * (`createdDesc` is the default).
 */
export type ListSalesSort =
  | "createdDesc"
  | "createdAsc"
  | "startAsc"
  | "startDesc"
  | "endAsc"
  | "endDesc";

/** Why a draft sale still needs setting up. */
export type SaleSetupReason = "no_lots" | "no_venue";

export type ListSalesFilter = {
  status?: SaleStatus | undefined;
  statuses?: SaleStatus[] | undefined;
  categoryId?: string | undefined;
  categoryIds?: string[] | undefined;
  /** Case-insensitive substring on title (staff lists). */
  q?: string | undefined;
  /**
   * Staff lists: `q` also matches the ATG auction id, the reference sent to ATG and the name of
   * the sale's department. Never set for the public, whose search is the title only.
   */
  searchStaffFields?: boolean | undefined;
  /** Staff lists: sales filed under these departments (top-level categories), at any depth. */
  departmentIds?: string[] | undefined;
  deliveryMode?: Sale["deliveryMode"] | undefined;
  /** Applies to ended sales — filters by buyer payment settlement on sold lots. */
  settlementStatus?: "settled" | "unsettled" | "to_settle" | "by_hand" | undefined;
  /**
   * Draft sales missing lots or onsite venue details. Sales ATG owns or still holds are left out:
   * their catalogue is set up on ATG's side.
   */
  needsSetup?: boolean | undefined;
  /** With `needsSetup`: only the drafts that need setting up for this reason. */
  needsSetupReason?: SaleSetupReason | undefined;
  /**
   * Staff lists: the sales in one bucket of the staff state rule (`saleStaffState`), evaluated at
   * `now`. A sale ATG owns takes its bucket from its ATG auction, not from its stored draft status.
   */
  staffState?: { bucket: StaffSaleBucket; now: Date } | undefined;
  /** Only sales pinned to the home page, ordered by `homePinOrder` (the `sort` is ignored). */
  pinnedOnly?: boolean | undefined;
  /** Staff lists: exactly these sales. */
  saleIds?: string[] | undefined;
  /** Staff lists: only sales ATG owns. */
  atgOwned?: boolean | undefined;
  /** Staff summaries: leave out ATG sales listed as a private test. */
  excludeAtgPrivateTest?: boolean | undefined;
  /** Public lists: also match draft sales owned by ATG (live matches scheduled/active, sold matches ended). */
  includeAtgOwnedDrafts?: boolean | undefined;
  /** Public lists: leave out test sales, so counts and pages never include them. */
  excludeTestSales?: boolean | undefined;
  /** Public lists: leave out sales the public reads as cancelled because every lot is withdrawn. */
  excludeCancelledByWithdrawal?: boolean | undefined;
  limit: number;
  offset: number;
  sort?: ListSalesSort | undefined;
};

/** Aggregate for archive / past-auctions views (ended lots). */
export type ArchiveEndedAggregateFilter = {
  endYear?: number | undefined;
  /** Only lots that ended at or after this moment. */
  endedSince?: Date | undefined;
  /** Leave out the lots of test sales. */
  excludeTestSales?: boolean | undefined;
};
