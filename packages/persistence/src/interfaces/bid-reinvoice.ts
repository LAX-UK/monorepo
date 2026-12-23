import type { ReinvoiceFacts, ReinvoiceRefusalCode } from "@auction/accounting-domain";

/** The Bid accounting mode credit notes are counted in: the one the switch aims Bid at now. */
export type ReinvoiceBooksMode = "dry_run" | "test_org" | "live";

/** Everything the staff screen and the action read about an invoice that may be re-invoiced. */
export type ReinvoiceView = {
  readonly facts: ReinvoiceFacts;
  readonly lotId: string;
  readonly lotTitle: string;
  readonly buyerLegalEntityId: string;
  readonly buyerAccountName: string | null;
  /** The credited invoice's number, once Books has numbered it. */
  readonly creditedInvoiceNumber: string | null;
  /** The new invoice, when one already follows. */
  readonly followedBy: { readonly invoiceId: string; readonly number: string | null } | null;
};

export type ReinvoiceInput = {
  readonly creditedInvoiceId: string;
  readonly actorUserId: string;
  /** Why staff raised it, kept with the audit entry. */
  readonly reason: string;
  /** Credit notes are counted in this mode; null when Bid is not aimed at Books at all. */
  readonly booksMode: ReinvoiceBooksMode | null;
  readonly raisedAt: Date;
  /** When the new invoice falls due. */
  readonly dueAt: Date;
};

export type ReinvoiceOutcome =
  | {
      readonly kind: "raised";
      readonly newInvoiceId: string;
      readonly paymentId: string;
      readonly lotId: string;
      readonly totalPence: number;
    }
  | { readonly kind: "refused"; readonly code: ReinvoiceRefusalCode; readonly message: string }
  | { readonly kind: "not_found" };

/** Reads the state a Re-invoice screen shows, without locking anything. */
export interface IBidReinvoiceReader {
  read(
    creditedInvoiceId: string,
    booksMode: ReinvoiceBooksMode | null,
  ): Promise<ReinvoiceView | null>;
}

/**
 * Raises the one new invoice after a credit note, in one transaction under the lot's lock, then the
 * credited invoice's: the buyer's win is taken up again, the credited invoice's lines are copied
 * to a new invoice that follows it, its payment is made, and the audit event is written. The
 * credited invoice and its credit note are never changed.
 */
export interface IBidReinvoiceRepository {
  reinvoice(input: ReinvoiceInput): Promise<ReinvoiceOutcome>;
}
