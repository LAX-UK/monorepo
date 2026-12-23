import type { Lot, PublicLotView } from "@auction/types";

/** Who is reading: a person, and the accounts they act for. Nobody signed in has neither. */
export type LotViewer = {
  userId: string | null;
  accountIds: ReadonlySet<string>;
};

export const ANONYMOUS_LOT_VIEWER: LotViewer = { userId: null, accountIds: new Set() };

/**
 * Every field a lot carries, sorted into the two kinds a reader can be shown. `party` fields name
 * a person or an account that took part in the lot (who bought it, who consigned it, who removed
 * it): only that party and staff may read them. Everything else describes the lot itself.
 *
 * The record is exhaustive on purpose. A field added to `Lot` does not compile until it is placed
 * here, so no new party id can reach a public read by being forgotten. Fields the row carries that
 * are not on `Lot` (a sale's time zone, a staff list's extras) are not classified and pass through:
 * the rule governs the lot's own fields only.
 */
export const LOT_FIELD_AUDIENCE = {
  id: "open",
  saleId: "open",
  lotNumber: "open",
  sellerId: "party",
  sellerLegalEntityId: "party",
  artistId: "open",
  artistReviewRequired: "open",
  title: "open",
  description: "open",
  medium: "open",
  dimensions: "open",
  photoIncludesFrame: "open",
  framedWidthCm: "open",
  framedHeightCm: "open",
  images: "open",
  imageAssets: "open",
  categoryIds: "open",
  categoryId: "open",
  auctionType: "open",
  startingPrice: "open",
  // Open here: the reserve amount is hidden from non-staff by `maskLotForPublicView`, not by party.
  reservePrice: "open",
  buyNowPrice: "open",
  currentPrice: "open",
  buyerPremiumRate: "open",
  checkoutPricing: "open",
  minBidIncrement: "open",
  autoBidEnabled: "open",
  autoBidStepMin: "open",
  autoBidStepMax: "open",
  autoBidStepPresets: "open",
  dutchDecrementAmount: "open",
  dutchDecrementIntervalMs: "open",
  dutchLastDecrementAt: "open",
  startTime: "open",
  endTime: "open",
  extendedUntil: "open",
  status: "open",
  voidedReason: "open",
  archivedSeller: "open",
  winnerId: "party",
  hasWinner: "open",
  resultPending: "open",
  atgSold: "open",
  atgClosed: "open",
  atgHammerPrice: "open",
  atgSaleState: "open",
  inRoomOnly: "open",
  buyerLegalEntityId: "party",
  createdAt: "open",
  updatedAt: "open",
  marketingDetails: "open",
  deletedAt: "open",
  deletedByUserId: "party",
} as const satisfies Record<keyof Lot, "open" | "party">;

type AudienceTable = typeof LOT_FIELD_AUDIENCE;
export type LotPartyKey = {
  [K in keyof AudienceTable]: AudienceTable[K] extends "party" ? K : never;
}[keyof AudienceTable];

export const LOT_PARTY_KEYS = (Object.keys(LOT_FIELD_AUDIENCE) as (keyof AudienceTable)[]).filter(
  (key): key is LotPartyKey => LOT_FIELD_AUDIENCE[key] === "party",
);

/** Whether the viewer is this lot's buyer, in person or through an account they act for. */
export function isViewersLot(lot: Lot, viewer: LotViewer): boolean {
  if (viewer.userId !== null && lot.winnerId === viewer.userId) return true;
  const account = lot.buyerLegalEntityId;
  return account != null && viewer.accountIds.has(account);
}

function isViewersConsignment(lot: Lot, viewer: LotViewer): boolean {
  const account = lot.sellerLegalEntityId;
  if (account != null && viewer.accountIds.has(account)) return true;
  return viewer.userId !== null && lot.sellerId === viewer.userId;
}

/**
 * When a party field may be read: only by the party it names. Staff never reach this table, since
 * their reads are not presented. `deletedByUserId` is never shown to anyone this table serves.
 */
const PARTY_FIELD_VISIBLE_TO: Record<LotPartyKey, (lot: Lot, viewer: LotViewer) => boolean> = {
  winnerId: isViewersLot,
  buyerLegalEntityId: isViewersLot,
  sellerId: isViewersConsignment,
  sellerLegalEntityId: isViewersConsignment,
  deletedByUserId: () => false,
};

/** A lot as a reader is given it: the party fields may be missing, so none can be relied on. */
export type LotForViewer<T extends Lot> = Omit<T, LotPartyKey> & Partial<Pick<T, LotPartyKey>>;

/** Any lot as a reader may be given it: the shape every read-side helper accepts. */
export type ReadableLot = LotForViewer<Lot>;

/** The same for a lot's public view (its reserve amount already left out). */
export type ReadablePublicLotView = Omit<PublicLotView, LotPartyKey> &
  Partial<Pick<PublicLotView, LotPartyKey>>;

/** A lot or its public view, as a reader may be given it. */
export type ReadableAnyLot = ReadableLot | ReadablePublicLotView;

/**
 * The lot as `viewer` may read it: the party fields of other people's dealings are left out (the
 * keys are absent, not null). Whether an ended lot sold stays as `hasWinner`, so a page can say
 * "Sold" without saying to whom.
 */
export function lotForViewer<T extends Lot>(lot: T, viewer: LotViewer): LotForViewer<T> {
  const hidden = LOT_PARTY_KEYS.filter(
    (key) => key in lot && !PARTY_FIELD_VISIBLE_TO[key](lot, viewer),
  );
  if (hidden.length === 0) return lot;
  const shown: Record<string, unknown> = { ...lot };
  for (const key of hidden) delete shown[key];
  if (lot.status === "ended") {
    shown.hasWinner = !lot.resultPending && (lot.winnerId != null || lot.hasWinner === true);
  }
  return shown as LotForViewer<T>;
}
