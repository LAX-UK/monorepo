import { formatStaffMoney } from "@auction/staff-ui";
import type { ReinvoiceStatus } from "@auction/validators";

/**
 * The Re-invoice row on the Buyer default card, ready to draw. Every state's words are fixed here
 * and nowhere else, in the same plain voice as the other invoice screens: what the action does,
 * what stays as it is, and why it is not available when it is not.
 */
export type ReinvoiceVm =
  | {
      kind: "available";
      summary: string;
      actionLabel: string;
      dialog: {
        title: string;
        description: string;
        confirmLabel: string;
        facts: { label: string; value: string }[];
        /** What staff still do themselves: LAX sends the buyer no notice that the sale is back. */
        contactBuyer: string;
      };
    }
  | { kind: "no_permission"; summary: string }
  | { kind: "not_available"; summary: string; reason: string }
  | { kind: "done"; summary: string; detail: string | null };

export const REINVOICE_COPY = {
  label: "New invoice",
  availableSummary:
    "The buyer can be invoiced again for this sale. The cancelled invoice and its credit note stay as they are.",
  action: "Re-invoice",
  confirm: "Raise new invoice",
  /** Nothing has been paid since the default: the buyer pays the new invoice themselves. */
  dialogDescription:
    "A new invoice is raised for the same lot, the same buyer and the same amount. The buyer is asked to pay it; LAX does not charge their card. The cancelled invoice and its credit note are not changed.",
  /** The buyer already paid after the default: that payment becomes the new invoice's payment. */
  dialogDescriptionPaid:
    "The buyer has already paid since the sale was cancelled. A new invoice is raised for the same lot, the same buyer and the same amount, and that payment is applied to it, so the new invoice is paid at once. The cancelled invoice and its credit note are not changed.",
  contactBuyer:
    "LAX does not tell the buyer that the sale is back on. Once the books issue the new invoice they email it to the buyer only from the live books, not in test. Contact the buyer yourself to say the sale has been taken up again.",
  contactBuyerPaid:
    "LAX does not tell the buyer that the sale is back on or that their payment has been applied. Once the books issue the new invoice they email it to the buyer only from the live books, not in test. Contact the buyer yourself.",
  reasonLabel: "Reason",
  reasonHelp: "Kept in the audit log.",
  reasonPlaceholder: "The buyer asked to complete the purchase after the default.",
  noPermission: "You need finance access to raise a new invoice.",
  notAvailable: "Not available",
  done: "A new invoice has been raised for this sale.",
  doneNumber: (number: string) => `Invoice ${number}`,
  doneNoNumber: "It gets its number when it is sent to the books.",
  success: "New invoice raised",
  successDetail: "The cancelled invoice and its credit note are unchanged.",
  successPaid: "New invoice raised and paid",
  successPaidDetail:
    "The buyer's payment was applied to it. The cancelled invoice and its credit note are unchanged.",
  failureTitle: "That did not go through",
} as const;

/** The row for where Re-invoice stands, or `null` when it could not be read (the row is left out). */
export function reinvoiceVm(
  status: ReinvoiceStatus | null | undefined,
  lotTitle: string,
): ReinvoiceVm | null {
  if (!status) return null;
  // Without finance access the read is the reduced one (the state only), so there is nothing to
  // show but who may raise it; a new invoice that already follows is shown to anyone.
  switch (status.state) {
    case "done":
      return {
        kind: "done",
        summary: REINVOICE_COPY.done,
        detail: status.newInvoiceNumber
          ? REINVOICE_COPY.doneNumber(status.newInvoiceNumber)
          : REINVOICE_COPY.doneNoNumber,
      };
    case "not_available":
      if (!status.canAct) return { kind: "no_permission", summary: REINVOICE_COPY.noPermission };
      return {
        kind: "not_available",
        summary: REINVOICE_COPY.notAvailable,
        reason: status.reason,
      };
    case "available":
      if (!status.canAct) return { kind: "no_permission", summary: REINVOICE_COPY.noPermission };
      return {
        kind: "available",
        summary: REINVOICE_COPY.availableSummary,
        actionLabel: REINVOICE_COPY.action,
        dialog: {
          title: `Raise a new invoice for ${lotTitle}?`,
          description:
            status.lateMoneyMinor === null
              ? REINVOICE_COPY.dialogDescription
              : REINVOICE_COPY.dialogDescriptionPaid,
          confirmLabel: REINVOICE_COPY.confirm,
          facts: [
            ...(status.creditedInvoiceNumber
              ? [{ label: "Cancelled invoice", value: status.creditedInvoiceNumber }]
              : []),
            { label: "New invoice total", value: formatStaffMoney(status.totalMinor) },
            ...(status.lateMoneyMinor !== null
              ? [{ label: "Already paid", value: formatStaffMoney(status.lateMoneyMinor) }]
              : []),
            ...(status.buyerAccountName
              ? [{ label: "Buyer", value: status.buyerAccountName }]
              : []),
          ],
          contactBuyer:
            status.lateMoneyMinor === null
              ? REINVOICE_COPY.contactBuyer
              : REINVOICE_COPY.contactBuyerPaid,
        },
      };
  }
}

/**
 * The refusals that mean the sale is not as the card showed it (a new invoice already exists, the
 * lot was sold again or offered, money was paused or arrived). After one of these the page is read
 * again, so the card shows where things stand now.
 */
export const REINVOICE_STATE_CHANGED_CODES: ReadonlySet<string> = new Set([
  "already_followed",
  "not_cancelled",
  "not_credited",
  "partly_credited",
  "not_latest_default",
  "payment_not_cancelled",
  "lot_returned_to_inventory",
  "offer_open",
  "sold_again",
  "sold_on_atg",
  "artwork_offered_elsewhere",
  "money_paused",
  "payment_record_missing",
  "late_money_unreadable",
  "late_money_no_charge",
  "late_money_not_supported_here",
  "late_money_more_than_one",
  "late_money_in_group",
  "late_money_overpaid",
  "late_money_part_paid",
  "late_money_already_recorded",
  "late_money_booked",
  "late_money_refunded",
  "late_money_refund_pending",
  "late_money_part_refunded",
  "late_money_refund_open",
  "late_money_held",
  "late_money_account_blocked",
]);
