import { LONDON_TIME_ZONE } from "@auction/datetime";
import type { RecipientClock, TemplateVarsByName } from "@auction/email";
import { formatMoneyMajor } from "@auction/email";
import { invoiceMoney } from "@auction/exports/documents";
import type { NotificationPayload } from "../services/interfaces/notification-channel.js";
import type { PaymentInvoiceDetails } from "./payment-invoice-details.reader.js";

type PaymentInvoiceVars = TemplateVarsByName["payment-invoice"];

export type PaymentInvoiceVarsInput = {
  /** The stored invoice; `null` when it cannot be read, and the email then carries the total only. */
  details: PaymentInvoiceDetails | null;
  payload: NotificationPayload;
  userName: string;
  clock: RecipientClock;
  /** The purchase page for this lot on the product's own host. */
  invoiceUrl: string;
  /** Where each kind of account adds the billing address that goes on its invoices. */
  addBillingAddressUrls: { individual: string; organisation: string };
};

/** "Lot 12 · Title", or the title alone for a lot without a number. */
function lotTitleLine(lot: { title: string; lotNumber: number | null }): string {
  return lot.lotNumber === null ? lot.title : `Lot ${lot.lotNumber} · ${lot.title}`;
}

/**
 * The payment-due email's variables. Figures come from the stored invoice and are formatted the
 * way the invoice PDF formats them; the due moment is the invoice's own due date, shown in
 * London time and on the reader's clock.
 */
export function paymentInvoiceVars(input: PaymentInvoiceVarsInput): PaymentInvoiceVars {
  const { details, payload, userName, clock } = input;
  const meta = payload.meta;
  const billTo = details?.billTo ?? {
    kind: "individual" as const,
    billToName: userName,
    addressLines: [],
    vatLine: null,
    addressIncomplete: true,
    poReference: null,
  };
  const addBillingAddressUrl =
    billTo.kind === "organisation"
      ? input.addBillingAddressUrls.organisation
      : input.addBillingAddressUrls.individual;
  const due = details ? clock.moment(details.dueAt, LONDON_TIME_ZONE) : null;
  const lot = details?.lot ?? { title: meta?.lotTitle ?? "Your lot", lotNumber: null };
  return {
    userName,
    invoiceNumber: details?.number ?? null,
    lots: [
      {
        title: lotTitleLine(lot),
        lines: (details?.lines ?? []).map((line) => ({
          label: line.label,
          amount: invoiceMoney(line.amountPence),
        })),
      },
    ],
    total: details
      ? invoiceMoney(details.totalPence)
      : (formatMoneyMajor(meta?.amount, meta?.currency) ?? payload.message),
    invoiceUrl: input.invoiceUrl,
    billTo,
    addBillingAddressUrl,
    ...(due ? { due } : {}),
    ...(due && clock.zoneNote ? { zoneNote: clock.zoneNote } : {}),
    ...(!due && meta?.dueDate ? { dueDate: meta.dueDate } : {}),
  };
}
