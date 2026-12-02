import { parseGalleryImages } from "@/lib/data/http/gallery-image.schema";
import { isIndexableObject, toObjectRecord } from "@/lib/data/http/object-guards";
import { zCoerceDate, zStringArrayFromUnknown } from "@/lib/data/http/schema-coerce";
import {
  type Lot,
  type LotMarketingDetails,
  type LotWithSaleZone,
  type PublicLotView,
  type WithSaleZone,
  isBuyerPremiumSource,
} from "@auction/types";
import { isBandedPremiumPolicyId, isBuyerPremiumRate } from "@auction/validators";
import { z } from "zod";

function parseMarketingDetails(raw: unknown): LotMarketingDetails {
  if (!isIndexableObject(raw)) return {};
  return raw as LotMarketingDetails;
}

function parseCheckoutPricing(raw: unknown): Lot["checkoutPricing"] | undefined {
  if (!isIndexableObject(raw)) return undefined;
  const hammerMajor = String(raw.hammerMajor ?? "").trim();
  const premiumMajor = String(raw.premiumMajor ?? "").trim();
  const totalMajor = String(raw.totalMajor ?? "").trim();
  const policyId = String(raw.policyId ?? "").trim();
  if (!hammerMajor || !policyId) return undefined;
  const rawKind = raw.kind;
  const kind: "flat" | "tiered" =
    rawKind === "tiered" || rawKind === "flat"
      ? rawKind
      : isBandedPremiumPolicyId(policyId)
        ? "tiered"
        : "flat";
  const premium = parseResolvedPremium(raw.premium);
  const premiumLabel = typeof raw.premiumLabel === "string" ? raw.premiumLabel.trim() : "";
  return {
    hammerMajor,
    premiumMajor,
    totalMajor,
    policyId,
    kind,
    ...(premium ? { premium } : {}),
    ...(premiumLabel ? { premiumLabel } : {}),
  };
}

/** The premium the server resolved for the lot: where it came from, its terms and its slices. */
function parseResolvedPremium(raw: unknown): NonNullable<Lot["checkoutPricing"]>["premium"] {
  if (!isIndexableObject(raw) || !isIndexableObject(raw.schedule)) return undefined;
  const source = raw.source;
  if (!isBuyerPremiumSource(source)) return undefined;
  const schedule = raw.schedule;
  const rate = (value: unknown) =>
    typeof value === "string" && isBuyerPremiumRate(value) ? value : null;
  const breakdown = (Array.isArray(raw.breakdown) ? raw.breakdown : []).flatMap(
    (slice: unknown) => {
      if (!isIndexableObject(slice)) return [];
      const r = rate(slice.rate);
      const base = Number(slice.baseMinor);
      return r && Number.isSafeInteger(base) && base >= 0 ? [{ rate: r, baseMinor: base }] : [];
    },
  );
  if (schedule.kind === "flat") {
    const flat = rate(schedule.rate);
    return flat ? { source, schedule: { kind: "flat", rate: flat }, breakdown } : undefined;
  }
  if (schedule.kind !== "bands" || !Array.isArray(schedule.bands)) return undefined;
  const bands = schedule.bands.flatMap((band: unknown) => {
    if (!isIndexableObject(band)) return [];
    const r = rate(band.rate);
    const from = Number(band.hammerThresholdMinor);
    return r && Number.isSafeInteger(from) && from >= 0
      ? [{ hammerThresholdMinor: from, rate: r }]
      : [];
  });
  return bands.length > 0 ? { source, schedule: { kind: "bands", bands }, breakdown } : undefined;
}

function nullableString(value: unknown): string | null {
  return value == null || value === "" ? null : String(value);
}

function positiveNumberOrNull(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const lotRowSchema = z
  .preprocess(toObjectRecord, z.record(z.unknown()))
  .transform((row): LotWithSaleZone => {
    const checkoutPricing = parseCheckoutPricing(row.checkoutPricing);
    const imageAssets = parseGalleryImages(row.imageAssets);

    return {
      id: String(row.id),
      saleId: nullableString(row.saleId),
      lotNumber:
        row.lotNumber == null || row.lotNumber === ""
          ? null
          : typeof row.lotNumber === "number"
            ? row.lotNumber
            : Number.parseInt(String(row.lotNumber), 10),
      ...(row.sellerId != null && row.sellerId !== "" ? { sellerId: String(row.sellerId) } : {}),
      ...(row.sellerLegalEntityId != null && row.sellerLegalEntityId !== ""
        ? { sellerLegalEntityId: String(row.sellerLegalEntityId) }
        : {}),
      artistId: row.artistId == null ? null : String(row.artistId),
      artistReviewRequired: Boolean(row.artistReviewRequired),
      categoryIds: zStringArrayFromUnknown.parse(row.categoryIds),
      title: String(row.title),
      description: row.description == null ? null : String(row.description),
      medium: nullableString(row.medium),
      dimensions: nullableString(row.dimensions),
      photoIncludesFrame: row.photoIncludesFrame === true,
      framedWidthCm: positiveNumberOrNull(row.framedWidthCm),
      framedHeightCm: positiveNumberOrNull(row.framedHeightCm),
      images: zStringArrayFromUnknown.parse(row.images),
      ...(imageAssets !== undefined ? { imageAssets } : {}),
      categoryId: String(row.categoryId ?? ""),
      auctionType: row.auctionType as Lot["auctionType"],
      startingPrice:
        row.startingPrice == null || row.startingPrice === "" ? "0.00" : String(row.startingPrice),
      reservePrice: row.reservePrice == null ? null : String(row.reservePrice),
      buyNowPrice: row.buyNowPrice == null ? null : String(row.buyNowPrice),
      currentPrice: String(row.currentPrice),
      // `null`: the lot uses its sale's premium (never a made-up default rate).
      buyerPremiumRate:
        row.buyerPremiumRate == null || row.buyerPremiumRate === ""
          ? null
          : String(row.buyerPremiumRate),
      ...(checkoutPricing !== undefined ? { checkoutPricing } : {}),
      minBidIncrement:
        row.minBidIncrement == null || row.minBidIncrement === ""
          ? "1.00"
          : String(row.minBidIncrement),
      dutchDecrementAmount: nullableString(row.dutchDecrementAmount),
      dutchDecrementIntervalMs:
        typeof row.dutchDecrementIntervalMs === "number" &&
        Number.isFinite(row.dutchDecrementIntervalMs)
          ? row.dutchDecrementIntervalMs
          : 60_000,
      dutchLastDecrementAt:
        row.dutchLastDecrementAt == null ? null : zCoerceDate.parse(row.dutchLastDecrementAt),
      startTime: zCoerceDate.parse(row.startTime),
      endTime: zCoerceDate.parse(row.endTime),
      ...(typeof row.timeZone === "string" && row.timeZone !== ""
        ? { timeZone: row.timeZone }
        : {}),
      status: row.status as Lot["status"],
      winnerId: row.winnerId == null ? null : String(row.winnerId),
      ...(typeof row.hasWinner === "boolean" ? { hasWinner: row.hasWinner } : {}),
      ...(row.resultPending === true ? { resultPending: true } : {}),
      ...(typeof row.atgSold === "boolean" ? { atgSold: row.atgSold } : {}),
      ...(typeof row.atgClosed === "boolean" ? { atgClosed: row.atgClosed } : {}),
      ...(typeof row.atgHammerPrice === "string" && row.atgHammerPrice !== ""
        ? { atgHammerPrice: row.atgHammerPrice }
        : {}),
      ...(row.atgSaleState === "live" || row.atgSaleState === "ended"
        ? { atgSaleState: row.atgSaleState }
        : {}),
      ...(row.inRoomOnly === true ? { inRoomOnly: true as const } : {}),
      createdAt: zCoerceDate.parse(row.createdAt),
      updatedAt: zCoerceDate.parse(row.updatedAt),
      marketingDetails: parseMarketingDetails(row.marketingDetails),
    };
  });

export const lotSchema = lotRowSchema as z.ZodType<LotWithSaleZone>;

export function parseLotSchema(raw: unknown): LotWithSaleZone {
  return lotSchema.parse(raw);
}

const publicLotViewRowSchema = z
  .preprocess(toObjectRecord, z.record(z.unknown()))
  .transform((row): WithSaleZone<Lot> | WithSaleZone<PublicLotView> => {
    const lot = lotRowSchema.parse(row);
    if (
      typeof row.hasReserve === "boolean" &&
      (row.reservePrice === undefined || row.reservePrice === null)
    ) {
      const { reservePrice: _reserve, ...rest } = lot;
      return {
        ...rest,
        hasReserve: row.hasReserve,
        reserveMet: row.reserveMet === true || row.reserveMet === false ? row.reserveMet : null,
      };
    }
    return lot;
  });

export const publicLotViewSchema = publicLotViewRowSchema as z.ZodType<
  WithSaleZone<Lot> | WithSaleZone<PublicLotView>
>;

export function parsePublicLotViewSchema(
  raw: unknown,
): WithSaleZone<Lot> | WithSaleZone<PublicLotView> {
  return publicLotViewSchema.parse(raw);
}

type _LotInfer = z.infer<typeof lotSchema>;
const _lotTypeGuard = null as unknown as _LotInfer satisfies Lot;
void _lotTypeGuard;
