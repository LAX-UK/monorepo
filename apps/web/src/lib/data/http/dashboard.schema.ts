import type {
  ArtistFollowRow,
  BidWithLot,
  ScheduledMaximum,
  ScheduledMaximumWithLot,
  WatchlistListParams,
  WatchlistWithLotRow,
} from "@/lib/data/dto/dashboard-dtos";
import { bidSchema } from "@/lib/data/http/bid.schema";
import { lotSchema } from "@/lib/data/http/lot.schema";
import { toObjectRecord } from "@/lib/data/http/object-guards";
import { zCoerceDate } from "@/lib/data/http/schema-coerce";
import {
  type ManualReviewReason,
  type PaymentStatus,
  type PortfolioRow,
  saleStatuses,
} from "@auction/types";
import { z } from "zod";

export type { ArtistFollowRow, BidWithLot, WatchlistListParams, WatchlistWithLotRow };

const paymentStatusSchema = z.enum([
  "pending",
  "authorized",
  "captured",
  "refunded",
  "requires_manual_review",
]);

const manualReviewReasonSchema = z.enum([
  "seller_archived",
  "high_value",
  "seller_archived_and_high_value",
  "aml_hold",
  "source_of_funds_required",
  "finance_release_required",
]);

const placedBySchema = z
  .object({ userId: z.string(), name: z.string().nullable() })
  .nullable()
  .catch(null);

const bidWithLotRowSchema = z.preprocess(toObjectRecord, z.record(z.unknown())).transform(
  (row): BidWithLot => ({
    bid: bidSchema.parse(row.bid),
    lot: row.lot == null ? null : lotSchema.parse(row.lot),
    ...(row.placedBy === undefined ? {} : { placedBy: placedBySchema.parse(row.placedBy) }),
  }),
) as z.ZodType<BidWithLot>;

const scheduledMaximumSchema = z.object({
  id: z.string(),
  lotId: z.string(),
  userId: z.string(),
  buyerLegalEntityId: z.string(),
  maxAmount: z.string(),
  placedAt: zCoerceDate,
  bidderName: z.string().nullish(),
}) as z.ZodType<ScheduledMaximum>;

const scheduledMaximumRowSchema = z.preprocess(toObjectRecord, z.record(z.unknown())).transform(
  (row): ScheduledMaximumWithLot => ({
    maximum: scheduledMaximumSchema.parse(row.maximum),
    lot: row.lot == null ? null : lotSchema.parse(row.lot),
    ...(row.placedBy === undefined ? {} : { placedBy: placedBySchema.parse(row.placedBy) }),
  }),
) as z.ZodType<ScheduledMaximumWithLot>;

const alertAmountSchema = z.string().nullable().catch(null);
const artistAlertSchema = z
  .object({ medium: alertAmountSchema, priceMin: alertAmountSchema, priceMax: alertAmountSchema })
  .catch({ medium: null, priceMin: null, priceMax: null });

const portfolioRowSchema = z
  .preprocess(toObjectRecord, z.record(z.unknown()))
  .transform((row): PortfolioRow => {
    const paymentRaw = row.payment;
    let payment: PortfolioRow["payment"] = null;
    if (paymentRaw != null && typeof paymentRaw === "object") {
      const p = paymentRaw as Record<string, unknown>;
      const statusResult = paymentStatusSchema.safeParse(p.status);
      if (statusResult.success) {
        const reasonResult = manualReviewReasonSchema.safeParse(p.manualReviewReason);
        payment = {
          id: String(p.id ?? ""),
          status: statusResult.data as PaymentStatus,
          manualReviewReason: reasonResult.success
            ? (reasonResult.data as ManualReviewReason)
            : null,
        };
      }
    }
    return {
      lot: lotSchema.parse(row.lot),
      payment,
    };
  }) as z.ZodType<PortfolioRow>;

/** What a watched lot's row is told about its partner sale; a payload it cannot read says so. */
const watchedAtgSaleSchema = z
  .discriminatedUnion("listing", [
    z.object({
      listing: z.literal("listed"),
      status: z.enum(saleStatuses),
      sellingPlatform: z.enum(["free", "lax", "atg", "cancelled"]).optional(),
      atgAuctionState: z.enum(["live", "ended"]).optional(),
      atgDistribution: z.enum(["public_marketplace", "private_test"]).optional(),
      atgBiddingClosed: z.boolean().optional(),
      atgWhiteLabelUrl: z.string().optional(),
      startTime: zCoerceDate,
      endTime: zCoerceDate,
    }),
    z.object({ listing: z.literal("no_longer_shown") }),
    z.object({ listing: z.literal("unreadable") }),
  ])
  .catch({ listing: "unreadable" });

const watchlistWithLotRowSchema = z.preprocess(toObjectRecord, z.record(z.unknown())).transform(
  (row): WatchlistWithLotRow => ({
    watchlistId: String(row.watchlistId ?? ""),
    lotId: String(row.lotId ?? ""),
    createdAt: zCoerceDate.parse(row.createdAt),
    lot: row.lot == null ? null : lotSchema.parse(row.lot),
    ...(row.atgSale === undefined
      ? {}
      : {
          atgSale: watchedAtgSaleSchema.parse(row.atgSale) as WatchlistWithLotRow["atgSale"] & {},
        }),
  }),
) as z.ZodType<WatchlistWithLotRow>;

const artistFollowRowSchema = z.preprocess(toObjectRecord, z.record(z.unknown())).transform(
  (row): ArtistFollowRow => ({
    watchlistId: String(row.id ?? ""),
    artistId: String(row.artistId ?? ""),
    createdAt: zCoerceDate.parse(row.createdAt),
    alert: artistAlertSchema.parse(row.alert),
  }),
) as z.ZodType<ArtistFollowRow>;

export {
  bidWithLotRowSchema,
  scheduledMaximumSchema,
  scheduledMaximumRowSchema,
  portfolioRowSchema,
  watchlistWithLotRowSchema,
  artistFollowRowSchema,
};
