import { isLockedPeriodReason } from "./attention.js";
import type { AccountingDocument } from "./document.js";
import { type DocumentRecord, canRequeue } from "./lifecycle.js";

/**
 * "Book on today's date": what a person may do with a document the books refused because its date
 * falls in a locked period. The same document goes again under the same LAX reference, with only
 * the date it is booked on moved to today (the first day that is certainly open).
 *
 * The stored document is never rewritten (a replayed event must still find the one it registered):
 * the new date is kept beside it and applied on every read (`bookedOn`), so a later retry, lookup
 * or read-back sees the same document the provider was sent.
 */

/** The day a document is booked on, or null for a contact, which has none. */
export function documentDate(document: AccountingDocument): string | null {
  switch (document.kind) {
    case "invoice":
    case "credit_note":
    case "bill":
      return document.issuedOn;
    case "payment":
      return document.receivedOn;
    case "bill_payment":
      return document.paidOn;
    case "expense":
      return document.spentOn;
    case "transfer":
      return document.transferredOn;
    case "contact":
      return null;
  }
}

const later = (a: string, b: string): string => (a > b ? a : b);

/**
 * The document as it is booked on `day`. Amounts, lines, reference and contact are untouched. A
 * date that may not fall before the document's own (an invoice's or bill's due date, the day a
 * credit note's money went back) moves to `day` only when it would.
 */
export function bookedOn(document: AccountingDocument, day: string): AccountingDocument {
  switch (document.kind) {
    case "invoice":
    case "bill":
      return { ...document, issuedOn: day, dueOn: later(document.dueOn, day) };
    case "credit_note":
      return {
        ...document,
        issuedOn: day,
        ...(document.refund
          ? {
              refund: { ...document.refund, refundedOn: later(document.refund.refundedOn, day) },
            }
          : {}),
      };
    case "payment":
      return { ...document, receivedOn: day };
    case "bill_payment":
      return { ...document, paidOn: day };
    case "expense":
      return { ...document, spentOn: day };
    case "transfer":
      return { ...document, transferredOn: day };
    case "contact":
      return document;
  }
}

export interface DateMove {
  /** The day the document is booked on now. */
  readonly from: string;
  /** Today, the day it would be booked on. */
  readonly to: string;
}

/**
 * The move offered for a document, or null when it is not offered: only for one refused for a
 * locked period that may be sent again, and dated before today (moving it to the date it already
 * has would be refused the same way).
 */
export function bookTodayMove(
  record: DocumentRecord,
  document: AccountingDocument,
  today: string,
): DateMove | null {
  const from = documentDate(document);
  if (from === null || from >= today) return null;
  if (record.status !== "failed" && record.status !== "needs_review") return null;
  return isLockedPeriodReason(record.reason) && canRequeue(record) ? { from, to: today } : null;
}
