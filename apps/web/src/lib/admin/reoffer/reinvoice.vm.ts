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
  dialogDescription:
    "Use this when the buyer has paid, or will pay, after the sale was cancelled. A new invoice is raised for the same lot and the same amount, and the buyer can pay it. The cancelled invoice and its credit note are not changed.",
  reasonLabel: "Reason",
  reasonHelp: "Kept in the audit log and with the new invoice.",
  reasonPlaceholder: "For example: the buyer paid by bank transfer the day after the default.",
  noPermission: "You need finance access to raise a new invoice.",
  notAvailable: "Not available",
  done: "A new invoice has been raised for this sale.",
  doneNumber: (number: string) => `Invoice ${number}`,
  doneNoNumber: "It gets its number when it is sent to the books.",
  success: "New invoice raised",
  successDetail: "The cancelled invoice and its credit note are unchanged.",
  failureTitle: "That did not go through",
} as const;

/** The row for where Re-invoice stands, or `null` when it could not be read (the row is left out). */
export function reinvoiceVm(
  status: ReinvoiceStatus | null | undefined,
  lotTitle: string,
): ReinvoiceVm | null {
  if (!status) return null;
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
          description: REINVOICE_COPY.dialogDescription,
          confirmLabel: REINVOICE_COPY.confirm,
          facts: [
            ...(status.creditedInvoiceNumber
              ? [{ label: "Cancelled invoice", value: status.creditedInvoiceNumber }]
              : []),
            { label: "New invoice total", value: formatStaffMoney(status.totalMinor) },
            ...(status.buyerAccountName
              ? [{ label: "Buyer", value: status.buyerAccountName }]
              : []),
          ],
        },
      };
  }
}
