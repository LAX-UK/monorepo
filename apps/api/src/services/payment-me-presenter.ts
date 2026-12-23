import type { PaymentRecord } from "@auction/persistence/interfaces";
import type { Lot, PaymentStatus } from "@auction/types";
import { gbpAmountToPence } from "../lib/decimal-money.js";
import type { ISettlementCompliancePolicy } from "./aml/settlement-compliance.policy.js";
import type { MediaUrlResolver } from "./media-url-resolver.js";
import type { BuyerInvoiceCopy } from "./payment/buyer-invoice-copies.js";
import type { ManualReviewReason, PaymentTierPolicy } from "./payment/payment-tier.policy.js";
import { resolveManualReviewReason } from "./payment/resolve-manual-review-reason.js";

/** Buyer-facing payment row returned by `GET /payments/me`.
 *
 * Intentionally narrow: only the fields the buyer dashboard surfaces. Internal
 * Stripe identifiers and seller-side metadata are not exposed.
 */
export type MyPaymentRowDTO = {
  id: string;
  lotId: string;
  lotTitle: string;
  lotImageUrl: string | null;
  /** Total settlement amount including buyer's premium, as a string in GBP. */
  amount: string;
  platformFee: string;
  currency: "GBP";
  status: PaymentStatus;
  /** ISO-8601 timestamp of when the payment row was created. */
  createdAt: string;
  /** LAX's stored copy of the invoice Books issued; only for a member who may download it. */
  invoiceDocumentId: string | null;
  /** The invoice's number (Books', or LAX's own while Books is not live); null until there is one. */
  invoiceNumber: string | null;
  /**
   * Where the member downloads the invoice: `books_copy` is LAX's stored copy of Books' invoice
   * (`invoiceDocumentId`), `lax_invoice` is LAX's own invoice (`/purchases/<lot>/invoice`). Null
   * when there is no invoice yet, or the member may not download it (they still see the number).
   */
  invoiceLink: "books_copy" | "lax_invoice" | null;
  /** Expected Stripe rail when checkout is available for a pending payment. */
  checkoutRail: "card" | "gb_bank_transfer" | null;
  /** Why finance review is required before checkout can be issued. */
  manualReviewReason: ManualReviewReason | null;
};

export type PresentMyPaymentsOptions = {
  paymentTierPolicy?: PaymentTierPolicy;
  /** Seller legal entity id → archived flag for manual-review reason derivation. */
  sellerArchivedByEntityId?: Map<string, boolean>;
  settlementCompliance?: ISettlementCompliancePolicy | null;
  /** The invoice shown for each payment (by payment id): the only source of an invoice. */
  invoiceCopies?: ReadonlyMap<string, BuyerInvoiceCopy>;
  /** Whether the viewer may download this row's invoice (the payer rule); default: no. */
  mayDownloadInvoice?: (row: PaymentRecord, lot: Lot | undefined) => boolean;
};

async function derivePresentationFields(
  row: PaymentRecord,
  policy: PaymentTierPolicy | undefined,
  sellerArchivedByEntityId: Map<string, boolean> | undefined,
  settlementCompliance: ISettlementCompliancePolicy | null | undefined,
): Promise<{
  checkoutRail: MyPaymentRowDTO["checkoutRail"];
  manualReviewReason: ManualReviewReason | null;
}> {
  if (!policy) {
    return { checkoutRail: null, manualReviewReason: null };
  }

  const buyerUserId = row.paidByUserId ?? row.buyerId;
  const amountPence = gbpAmountToPence(row.amount);
  const sellerArchived =
    row.sellerLegalEntityId != null
      ? (sellerArchivedByEntityId?.get(row.sellerLegalEntityId) ?? false)
      : false;

  if (buyerUserId) {
    const { manualReviewReason } = await resolveManualReviewReason({
      buyerUserId,
      amountPence,
      sellerArchived,
      paymentTierPolicy: policy,
      settlementCompliance,
      excludePaymentId: row.id,
      paymentStatus: row.status,
    });

    if (manualReviewReason) {
      return { checkoutRail: null, manualReviewReason };
    }
  } else if (row.status === "requires_manual_review") {
    return {
      checkoutRail: null,
      manualReviewReason: policy.resolveManualReviewReason(amountPence, sellerArchived),
    };
  }

  if (row.status === "pending" || row.status === "authorized") {
    return {
      checkoutRail: policy.resolveCheckoutRail(amountPence),
      manualReviewReason: null,
    };
  }

  return { checkoutRail: null, manualReviewReason: null };
}

/** Map domain payment rows + their lots to the buyer-facing DTO list.
 * Resolves the first lot image to a public URL via `mediaUrlResolver`.
 */
export async function presentMyPayments(
  rows: PaymentRecord[],
  lotById: Map<string, Lot>,
  mediaUrlResolver: MediaUrlResolver | undefined,
  options: PresentMyPaymentsOptions = {},
): Promise<MyPaymentRowDTO[]> {
  const {
    paymentTierPolicy,
    sellerArchivedByEntityId,
    settlementCompliance,
    invoiceCopies,
    mayDownloadInvoice,
  } = options;
  return Promise.all(
    rows.map(async (row) => {
      const lot = lotById.get(row.lotId);
      const firstImage = lot?.images[0];
      const lotImageUrl = firstImage
        ? mediaUrlResolver
          ? ((await mediaUrlResolver.resolveMany([firstImage]))[0] ?? null)
          : firstImage
        : null;
      const { checkoutRail, manualReviewReason } = await derivePresentationFields(
        row,
        paymentTierPolicy,
        sellerArchivedByEntityId,
        settlementCompliance,
      );
      const copy = invoiceCopies?.get(row.id);
      const downloadable = copy !== undefined && (mayDownloadInvoice?.(row, lot) ?? false);
      return {
        id: row.id,
        lotId: row.lotId,
        lotTitle: lot?.title ?? "Removed lot",
        lotImageUrl,
        amount: row.amount,
        platformFee: row.platformFee,
        currency: "GBP" as const,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        invoiceDocumentId: downloadable ? (copy?.documentId ?? null) : null,
        invoiceNumber: copy?.number ?? null,
        invoiceLink: !downloadable ? null : copy?.kind === "books" ? "books_copy" : "lax_invoice",
        checkoutRail,
        manualReviewReason,
      };
    }),
  );
}
