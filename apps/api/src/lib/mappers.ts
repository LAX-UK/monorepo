import type { lot, payment } from "@auction/db/schema";
import type { LotStaffRead } from "@auction/domain";
import { mapBidRow, mapItemSubmissionRow, mapLotRow, mapSaleRow } from "@auction/persistence/lib";
import type {
  Lot,
  LotSummary,
  Payment,
  PaymentStatus,
  SaleStatus,
  WithSaleZone,
} from "@auction/types";
import type { InferSelectModel } from "drizzle-orm";
import type { ReadableAnyLot } from "./public-lot-parties.js";

export { mapBidRow, mapItemSubmissionRow, mapLotRow, mapSaleRow };

type PaymentRow = InferSelectModel<typeof payment>;

type LotRow = InferSelectModel<typeof lot>;

function requireBackfilledLegalEntityId(value: string | null, context: string): string {
  if (!value) {
    throw new Error(`missing_backfilled_legal_entity_id:${context}`);
  }
  return value;
}

function summaryMarketingDetails(lot: Pick<Lot, "marketingDetails">): Lot["marketingDetails"] {
  const estimate = lot.marketingDetails?.estimate;
  return estimate ? { estimate } : {};
}

/** Whether an ended lot sold: from the buyer when the row names one, else from `hasWinner`. */
function lotSold(lot: Partial<Pick<Lot, "winnerId" | "hasWinner">>): boolean {
  return lot.winnerId != null || lot.hasWinner === true;
}

export function mapLotToSummary(lot: WithSaleZone<ReadableAnyLot>): LotSummary {
  return {
    id: lot.id,
    saleId: lot.saleId,
    lotNumber: lot.lotNumber,
    title: lot.title,
    status: lot.status,
    currentPrice: lot.currentPrice,
    startingPrice: lot.startingPrice,
    auctionType: lot.auctionType,
    medium: lot.medium,
    startTime: lot.startTime,
    endTime: lot.endTime,
    ...(lot.timeZone ? { timeZone: lot.timeZone } : {}),
    images: lot.images,
    ...(lot.imageAssets?.length ? { imageAssets: lot.imageAssets } : {}),
    categoryIds: lot.categoryIds ?? (lot.categoryId ? [lot.categoryId] : []),
    marketingDetails: summaryMarketingDetails(lot),
    ...(lot.status === "ended" ? { hasWinner: lotSold(lot) } : {}),
    ...(lot.status === "ended" && lot.resultPending ? { resultPending: true } : {}),
    ...(lot.atgSaleState ? { atgSaleState: lot.atgSaleState } : {}),
    ...(lot.inRoomOnly ? { inRoomOnly: true as const } : {}),
    ...(lot.atgClosed !== undefined ? { atgClosed: lot.atgClosed } : {}),
    ...(lot.atgSold !== undefined ? { atgSold: lot.atgSold } : {}),
    ...(lot.atgHammerPrice ? { atgHammerPrice: lot.atgHammerPrice } : {}),
    // A sold lot's price with the buyer's premium, so a result is shown as the buyer paid it.
    ...(lot.status === "ended" && lotSold(lot) && lot.checkoutPricing
      ? { checkoutPricing: lot.checkoutPricing }
      : {}),
  };
}

export type LotStaffListExtras = {
  lifecycleSummary?: {
    lastEventType: string;
    lastEventAt: string;
    returnCount: number;
  };
  deleteEligibility?: {
    canDelete: boolean;
    confirmationPhrase: string | null;
    blockers: string[];
  };
  connectRequired?: boolean;
  /** A lot on ATG: what the staff state rule reads of it. Staff reads only. */
  staff?: LotStaffRead;
  /** Where the lot sits in its sale's featured list (1 is first); null when it is not featured. */
  featuredRank?: number | null;
  /** How many lots its sale features, stale ids included: the list is full at 12. */
  saleFeaturedCount?: number;
  /** Its sale's status, so the list can hide "Featured" once the sale is over. */
  saleStatus?: SaleStatus;
};

/** Staff catalogue list row — table fields without checkout pricing or heavy catalogue payload. */
export function mapLotToStaffListRow(lot: WithSaleZone<Lot> & LotStaffListExtras) {
  const {
    checkoutPricing: _checkoutPricing,
    imageAssets: _imageAssets,
    description: _description,
    marketingDetails: _marketingDetails,
    ...base
  } = lot as WithSaleZone<Lot> &
    LotStaffListExtras & {
      checkoutPricing?: unknown;
      imageAssets?: unknown;
    };
  return {
    id: base.id,
    saleId: base.saleId,
    lotNumber: base.lotNumber,
    title: base.title,
    status: base.status,
    auctionType: base.auctionType,
    currentPrice: base.currentPrice,
    endTime: base.endTime,
    startTime: base.startTime,
    ...(base.timeZone ? { timeZone: base.timeZone } : {}),
    images: base.images,
    categoryIds: base.categoryIds ?? (base.categoryId ? [base.categoryId] : []),
    categoryId: base.categoryId,
    sellerLegalEntityId: base.sellerLegalEntityId,
    createdAt: base.createdAt,
    updatedAt: base.updatedAt,
    // Whether an ended lot sold, without naming the buyer, so the list reads Sold or Unsold.
    ...(base.status === "ended" ? { hasWinner: base.winnerId != null } : {}),
    ...(lot.lifecycleSummary ? { lifecycleSummary: lot.lifecycleSummary } : {}),
    ...(lot.deleteEligibility ? { deleteEligibility: lot.deleteEligibility } : {}),
    ...(lot.connectRequired !== undefined ? { connectRequired: lot.connectRequired } : {}),
    ...(lot.staff ? { staff: lot.staff } : {}),
    ...(lot.featuredRank !== undefined ? { featuredRank: lot.featuredRank } : {}),
    ...(lot.saleFeaturedCount !== undefined ? { saleFeaturedCount: lot.saleFeaturedCount } : {}),
    ...(lot.saleStatus !== undefined ? { saleStatus: lot.saleStatus } : {}),
  };
}

export function mapLotSummaryRow(row: LotRow, categoryIds: string[] = []): LotSummary {
  return mapLotToSummary(mapLotRow(row, categoryIds));
}

export function mapPaymentRow(row: PaymentRow): Payment {
  return {
    id: row.id,
    lotId: row.lotId,
    buyerLegalEntityId: requireBackfilledLegalEntityId(
      row.buyerLegalEntityId,
      `payment:${row.id}:buyer`,
    ),
    sellerLegalEntityId: requireBackfilledLegalEntityId(
      row.sellerLegalEntityId,
      `payment:${row.id}:seller`,
    ),
    amount: String(row.amount),
    platformFee: String(row.platformFee),
    stripePaymentIntentId: row.stripePaymentIntentId ?? null,
    stripeChargeId: row.stripeChargeId ?? null,
    stripeRefundId: row.stripeRefundId ?? null,
    status: row.status as PaymentStatus,
    createdAt: row.createdAt,
  };
}
