import { toObjectRecord } from "@/lib/data/http/object-guards";
import type { PaymentStatus } from "@auction/types";
import { z } from "zod";

/** DTO returned by `GET /payments/me`.
 * Mirrors `MyPaymentRowDTO` in the API. Kept narrow on purpose — the buyer
 * dashboard does not need Stripe identifiers or seller-side metadata.
 */
export type MyPaymentRow = {
  id: string;
  lotId: string;
  lotTitle: string;
  lotImageUrl: string | null;
  amount: string;
  platformFee: string;
  currency: "GBP";
  status: PaymentStatus;
  /** ISO-8601 string. Parsed lazily by the view-model. */
  createdAt: string;
  /** LAX's stored copy of the invoice Books issued; only for a member who may download it. */
  invoiceDocumentId: string | null;
  invoiceNumber: string | null;
  /** Where the invoice downloads from; null when there is none or the member may not take it. */
  invoiceLink: "books_copy" | "lax_invoice" | null;
  checkoutRail: "card" | "gb_bank_transfer" | null;
  manualReviewReason:
    | "seller_archived"
    | "high_value"
    | "seller_archived_and_high_value"
    | "aml_hold"
    | "source_of_funds_required"
    | "finance_release_required"
    | null;
};

export type MyPaymentsListParams = {
  status?: PaymentStatus;
};

/** Winner checkout: current fulfilment / logistics state for the lot. */
export type LotFulfilmentSnapshot = {
  id: string;
  lotId: string;
  status: string;
  paymentId: string | null;
  fulfilmentMethod: "collection" | "shipping" | null;
  shippingCarrier: string | null;
  trackingNumber: string | null;
  collectedBy: string | null;
  collectedAt: string | null;
};

const manualReviewReasons = [
  "seller_archived",
  "high_value",
  "seller_archived_and_high_value",
  "aml_hold",
  "source_of_funds_required",
  "finance_release_required",
] as const;

const paymentStatusSchema = z.enum([
  "pending",
  "authorized",
  "captured",
  "refunded",
  "requires_manual_review",
]);

export const myPaymentRowSchema = z
  .preprocess(toObjectRecord, z.record(z.unknown()))
  .transform((row): MyPaymentRow => {
    const statusResult = paymentStatusSchema.safeParse(row.status);
    const manualReview = row.manualReviewReason;
    return {
      id: String(row.id ?? ""),
      lotId: String(row.lotId ?? ""),
      lotTitle: String(row.lotTitle ?? ""),
      lotImageUrl: row.lotImageUrl == null ? null : String(row.lotImageUrl),
      amount: String(row.amount ?? ""),
      platformFee: String(row.platformFee ?? ""),
      currency: "GBP",
      status: statusResult.success ? statusResult.data : "pending",
      createdAt: String(row.createdAt ?? ""),
      invoiceDocumentId: row.invoiceDocumentId == null ? null : String(row.invoiceDocumentId),
      invoiceNumber: row.invoiceNumber == null ? null : String(row.invoiceNumber),
      invoiceLink:
        row.invoiceLink === "books_copy" || row.invoiceLink === "lax_invoice"
          ? row.invoiceLink
          : null,
      checkoutRail:
        row.checkoutRail === "card" || row.checkoutRail === "gb_bank_transfer"
          ? row.checkoutRail
          : null,
      manualReviewReason:
        typeof manualReview === "string" &&
        (manualReviewReasons as readonly string[]).includes(manualReview)
          ? (manualReview as MyPaymentRow["manualReviewReason"])
          : null,
    };
  }) as z.ZodType<MyPaymentRow>;

export const lotFulfilmentSnapshotSchema = z
  .preprocess(toObjectRecord, z.record(z.unknown()))
  .transform((row): LotFulfilmentSnapshot => {
    const method = row.fulfilmentMethod;
    return {
      id: String(row.id ?? ""),
      lotId: String(row.lotId ?? ""),
      status: String(row.status ?? ""),
      paymentId: row.paymentId == null ? null : String(row.paymentId),
      fulfilmentMethod: method === "collection" || method === "shipping" ? method : null,
      shippingCarrier: row.shippingCarrier == null ? null : String(row.shippingCarrier),
      trackingNumber: row.trackingNumber == null ? null : String(row.trackingNumber),
      collectedBy: row.collectedBy == null ? null : String(row.collectedBy),
      collectedAt: row.collectedAt == null ? null : String(row.collectedAt),
    };
  }) as z.ZodType<LotFulfilmentSnapshot>;

export const nullableLotFulfilmentSnapshotSchema = lotFulfilmentSnapshotSchema.nullable();

/** A work won for the organisation being acted for (`GET /payments/entity/wins`). */
export type EntityWonLot = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  imageUrl: string | null;
  /** ISO-8601 string. */
  endedAt: string;
  /** Absent for members whose role may not see money. */
  hammerPrice: string | null;
};

export const entityWonLotSchema = z
  .object({
    lotId: z.string(),
    lotNumber: z.number().nullable(),
    title: z.string(),
    imageUrl: z.string().nullable(),
    endedAt: z.string(),
    hammerPrice: z.string().optional(),
  })
  .transform(
    (row): EntityWonLot => ({ ...row, hammerPrice: row.hammerPrice ?? null }),
  ) as z.ZodType<EntityWonLot>;
