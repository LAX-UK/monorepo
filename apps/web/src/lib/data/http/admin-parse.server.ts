import "server-only";

import { type PaymentStatus, type PayoutStatus, isPayoutStatus } from "@auction/types";

export type AdminPaymentRow = {
  id: string;
  lotId: string;
  buyerId: string;
  sellerId: string;
  amount: string;
  platformFee: string;
  status: PaymentStatus;
  createdAt: Date;
  xeroInvoiceNumber: string | null;
  xeroOnlineInvoiceUrl: string | null;
  xeroSyncStatus: "pending_sync" | "synced" | "error" | null;
  xeroLastError: string | null;
};

export type AdminPayoutRow = {
  id: string;
  legalEntityId: string;
  periodStart: string;
  periodEnd: string;
  grossAmount: string;
  platformFee: string;
  stripeFee: string;
  netAmount: string;
  currency: string;
  status: PayoutStatus;
  stripeTransferId: string | null;
  xeroBillId: string | null;
  failureReason: string | null;
  processedAt: string | null;
  statementUrl: string | null;
  statementGenerationError: string | null;
  createdAt: string;
  /** When the reconcile flagged a `sending` payout: a transfer on it has been unknown for a day. */
  sendNeedsAttentionAt?: string | null;
  /** A non-legacy line transfer is pending or of unknown outcome: a retry has to wait for Stripe. */
  sendWaitingOnStripe?: boolean;
  /** The payout is `sending` and its send is not moving, so staff may start it again. */
  sendStalled?: boolean;
  /** Pence of the net that no live transfer covers: what a retry would send. */
  sendUnsentMinor?: number | null;
  /** The seller's display name, joined by the list read. */
  legalEntityName?: string | null;
  /**
   * The hammer of the lot sales on the payout, from their seller-terms snapshots; `null` on a
   * payout paid before payouts followed the signed agreement.
   */
  hammerAmount?: string | null;
};

export function isPaymentStatus(s: string): s is PaymentStatus {
  return (
    s === "pending" ||
    s === "authorized" ||
    s === "captured" ||
    s === "refunded" ||
    s === "requires_manual_review"
  );
}

export function isXeroSyncStatus(s: unknown): s is NonNullable<AdminPaymentRow["xeroSyncStatus"]> {
  return s === "pending_sync" || s === "synced" || s === "error";
}

export function parseAdminPaymentRow(raw: unknown): AdminPaymentRow {
  const o = raw as Record<string, unknown>;
  const status = typeof o.status === "string" && isPaymentStatus(o.status) ? o.status : "pending";
  const lotId = o.lotId != null ? String(o.lotId) : String(o.auctionId ?? "");
  const xeroSync = o.xeroSyncStatus;
  return {
    id: String(o.id ?? ""),
    lotId,
    buyerId: String(o.buyerId ?? o.paidByUserId ?? ""),
    sellerId: String(o.sellerId ?? ""),
    amount: String(o.amount ?? "0"),
    platformFee: String(o.platformFee ?? "0"),
    status,
    createdAt: o.createdAt instanceof Date ? o.createdAt : new Date(String(o.createdAt ?? "")),
    xeroInvoiceNumber: o.xeroInvoiceNumber != null ? String(o.xeroInvoiceNumber) : null,
    xeroOnlineInvoiceUrl: o.xeroOnlineInvoiceUrl != null ? String(o.xeroOnlineInvoiceUrl) : null,
    xeroSyncStatus: isXeroSyncStatus(xeroSync) ? xeroSync : null,
    xeroLastError: o.xeroLastError != null ? String(o.xeroLastError) : null,
  };
}

export function parseAdminPayoutRow(raw: unknown): AdminPayoutRow {
  const o = raw as Record<string, unknown>;
  return {
    id: String(o.id ?? ""),
    legalEntityId: String(o.legalEntityId ?? ""),
    periodStart: String(o.periodStart ?? ""),
    periodEnd: String(o.periodEnd ?? ""),
    grossAmount: String(o.grossAmount ?? "0.00"),
    platformFee: String(o.platformFee ?? "0.00"),
    stripeFee: String(o.stripeFee ?? "0.00"),
    netAmount: String(o.netAmount ?? "0.00"),
    currency: String(o.currency ?? "GBP"),
    status: isPayoutStatus(o.status) ? o.status : "scheduled",
    stripeTransferId: o.stripeTransferId == null ? null : String(o.stripeTransferId),
    xeroBillId: o.xeroBillId == null ? null : String(o.xeroBillId),
    failureReason: o.failureReason == null ? null : String(o.failureReason),
    processedAt: o.processedAt == null ? null : String(o.processedAt),
    statementUrl: o.statementUrl == null ? null : String(o.statementUrl),
    statementGenerationError:
      o.statementGenerationError == null ? null : String(o.statementGenerationError),
    createdAt: String(o.createdAt ?? ""),
    sendNeedsAttentionAt: o.sendNeedsAttentionAt == null ? null : String(o.sendNeedsAttentionAt),
    sendWaitingOnStripe: o.sendWaitingOnStripe === true,
    sendStalled: o.sendStalled === true,
    sendUnsentMinor: typeof o.sendUnsentMinor === "number" ? o.sendUnsentMinor : null,
    legalEntityName:
      typeof o.legalEntityName === "string" && o.legalEntityName.trim()
        ? o.legalEntityName.trim()
        : null,
    hammerAmount: sellerTermsHammer(o.sellerTermsTotals),
  };
}

/** The hammer total a payout's seller-terms totals carry, or null when it has none. */
function sellerTermsHammer(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const hammer = (raw as { hammer?: unknown }).hammer;
  return hammer == null ? null : String(hammer);
}
