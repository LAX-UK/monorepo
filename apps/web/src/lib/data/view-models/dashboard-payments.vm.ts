import {
  dashboardCheckoutLotUrl,
  dashboardSofRequirementsUrl,
} from "@/lib/dashboard/dashboard-copy";
import type { MyPaymentRow } from "@/lib/data/http/payments.server";
import { formatMoney } from "@/lib/format-currency";
import { getPaymentStatusView } from "@/lib/presenters/payment-status";
import { purchaseInvoiceHref } from "@/lib/purchases/purchase-invoice";
import { purchaseDocumentHref } from "@/lib/purchases/purchase-invoice-card.vm";
import { LONDON_TIME_ZONE, formatDate } from "@auction/datetime";
import type { ManualReviewReason, PaymentStatus } from "@auction/types";

/** Display-ready row consumed by the buyer payments page. Pure shape. */
export type PaymentDisplayRow = {
  id: string;
  lotId: string;
  lotTitle: string;
  lotImageUrl: string | null;
  /** Pre-formatted total for direct rendering. */
  amountLabel: string;
  /** Localised, sentence-case date for `<time>` children. */
  createdAtLabel: string;
  /** ISO-8601 string for the `<time dateTime>` attribute. */
  createdAtIso: string;
  status: PaymentStatus;
  statusLabel: string;
  statusTone: ReturnType<typeof getPaymentStatusView>["tone"];
  /** Primary action target. `"pay"` opens per-lot checkout; `"invoice"` opens
   * LAX's copy of the invoice Books issued; `"none"` shows nothing; `"review"`
   * indicates a compliance hold — show a reason label instead of a pay CTA. */
  primaryAction:
    | { kind: "pay"; href: string; label: string }
    | { kind: "invoice"; href: string; label: string; ariaLabel: string }
    | { kind: "review"; href: string; reason: ManualReviewReason }
    | { kind: "none" };
  invoiceNumber: string | null;
  /** Compliance or finance review reason, if known. */
  manualReviewReason: ManualReviewReason | null;
};

function paymentDate(iso: string): { label: string; iso: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { label: iso, iso };
  return { label: formatDate(d, LONDON_TIME_ZONE), iso: d.toISOString() };
}

/** Build the buyer's primary CTA per row. Pending → pay (unless compliance-held); otherwise invoice if known. */
function buildPrimaryAction(row: MyPaymentRow): PaymentDisplayRow["primaryAction"] {
  if (row.status === "pending") {
    const reason = row.manualReviewReason;
    if (reason === "aml_hold" || reason === "source_of_funds_required") {
      return {
        kind: "review",
        href:
          reason === "source_of_funds_required"
            ? dashboardSofRequirementsUrl()
            : dashboardCheckoutLotUrl(row.lotId),
        reason,
      };
    }
    return {
      kind: "pay",
      href: dashboardCheckoutLotUrl(row.lotId),
      label: "Pay now",
    };
  }
  if (row.status === "requires_manual_review") {
    const reason = row.manualReviewReason;
    if (reason) {
      return {
        kind: "review",
        href:
          reason === "source_of_funds_required"
            ? dashboardSofRequirementsUrl()
            : dashboardCheckoutLotUrl(row.lotId),
        reason,
      };
    }
  }
  // LAX's stored copy of Books' invoice, or LAX's own invoice while Books is not live.
  const invoiceHref =
    row.invoiceLink === "books_copy" && row.invoiceDocumentId
      ? purchaseDocumentHref(row.lotId, row.invoiceDocumentId)
      : row.invoiceLink === "lax_invoice"
        ? purchaseInvoiceHref(row.lotId)
        : null;
  if (invoiceHref) {
    return {
      kind: "invoice",
      href: invoiceHref,
      label: "View invoice",
      ariaLabel: `View invoice for ${row.lotTitle} (opens in a new tab)`,
    };
  }
  return { kind: "none" };
}

/** Map API rows to display rows. Pure: deterministic, no IO, no globals beyond
 * the shared `Intl` formatter. */
export function toPaymentDisplayRows(rows: MyPaymentRow[]): PaymentDisplayRow[] {
  return rows.map((row) => {
    const view = getPaymentStatusView(row.status);
    const { label: createdAtLabel, iso: createdAtIso } = paymentDate(row.createdAt);
    return {
      id: row.id,
      lotId: row.lotId,
      lotTitle: row.lotTitle,
      lotImageUrl: row.lotImageUrl,
      amountLabel: formatMoney(row.amount, row.currency),
      createdAtLabel,
      createdAtIso,
      status: row.status,
      statusLabel: view.label,
      statusTone: view.tone,
      primaryAction: buildPrimaryAction(row),
      invoiceNumber: row.invoiceNumber,
      manualReviewReason: row.manualReviewReason,
    };
  });
}

/** Most-recent first ordering. Stable for ties (uses original index). */
export function sortPaymentsNewestFirst(rows: PaymentDisplayRow[]): PaymentDisplayRow[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const ta = Date.parse(a.row.createdAtIso);
      const tb = Date.parse(b.row.createdAtIso);
      if (Number.isNaN(ta) && Number.isNaN(tb)) return a.index - b.index;
      if (Number.isNaN(ta)) return 1;
      if (Number.isNaN(tb)) return -1;
      if (tb !== ta) return tb - ta;
      return a.index - b.index;
    })
    .map(({ row }) => row);
}
