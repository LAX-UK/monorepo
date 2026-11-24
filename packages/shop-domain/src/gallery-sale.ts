/**
 * A print sold in person in the gallery and recorded by staff in LAX Admin (design:
 * docs/design/zoho-catalogue-master.md, section 2.3). The sale is a shop order on the `gallery`
 * sales channel, so the edition, invoice, VAT, fulfilment and Zoho order mirror are the online
 * order's own. These are the rules the gallery adds: how the buyer paid, the reference that
 * matches the payment to the terminal or bank statement, and when the print counts as sold.
 *
 * Owners' answer (2026-11-24): a gallery sale counts as Sold only when it is paid in full; until
 * then the print is Reserved for the buyer.
 */

export const GALLERY_PAYMENT_METHODS = ["card_terminal", "bank_transfer", "cash"] as const;
export type GalleryPaymentMethod = (typeof GALLERY_PAYMENT_METHODS)[number];

export const GALLERY_PAYMENT_METHOD_LABELS: Record<GalleryPaymentMethod, string> = {
  card_terminal: "Card terminal",
  bank_transfer: "Bank transfer",
  cash: "Cash",
};

/** What the reference is called for each method; cash has none. */
export const GALLERY_PAYMENT_REFERENCE_LABELS: Record<GalleryPaymentMethod, string | null> = {
  card_terminal: "Terminal receipt number",
  bank_transfer: "Transfer reference",
  cash: null,
};

/** The longest reference stored (the column's check allows 1 to 120 characters). */
export const GALLERY_PAYMENT_REFERENCE_MAX_LENGTH = 120;

export function isGalleryPaymentMethod(value: unknown): value is GalleryPaymentMethod {
  return (GALLERY_PAYMENT_METHODS as readonly unknown[]).includes(value);
}

/** Whether staff must give a reference: the card terminal and bank transfers are reconciled by it. */
export function galleryPaymentNeedsReference(method: GalleryPaymentMethod): boolean {
  return GALLERY_PAYMENT_REFERENCE_LABELS[method] !== null;
}

export type GalleryPaymentProblem =
  | { field: "paymentMethod"; code: "missing" }
  | { field: "paymentReference"; code: "missing" | "too_long" };

/**
 * Checks the payment that completes a gallery sale. A reference is required for the card terminal
 * and bank transfers, trimmed, and never stored for cash. Returns the values to store or every
 * problem found, so a form can show them all at once.
 */
export function checkGalleryPayment(input: {
  paymentMethod: string | null | undefined;
  paymentReference: string | null | undefined;
}):
  | { ok: true; paymentMethod: GalleryPaymentMethod; paymentReference: string | null }
  | { ok: false; problems: GalleryPaymentProblem[] } {
  const method = input.paymentMethod;
  if (!isGalleryPaymentMethod(method)) {
    return { ok: false, problems: [{ field: "paymentMethod", code: "missing" }] };
  }
  const reference = input.paymentReference?.trim() ?? "";
  if (!galleryPaymentNeedsReference(method)) {
    return { ok: true, paymentMethod: method, paymentReference: null };
  }
  if (reference.length === 0) {
    return { ok: false, problems: [{ field: "paymentReference", code: "missing" }] };
  }
  if (reference.length > GALLERY_PAYMENT_REFERENCE_MAX_LENGTH) {
    return { ok: false, problems: [{ field: "paymentReference", code: "too_long" }] };
  }
  return { ok: true, paymentMethod: method, paymentReference: reference };
}

/**
 * A sale not paid in full reserves the print for its buyer with no end date (staff record the
 * payment or cancel), so it must be someone LAX can chase: a client. A walk-in buyer with no client
 * record pays in full there and then.
 */
export function galleryReservationNeedsClient(input: {
  paidInFull: boolean;
  clientPartyId: string | null | undefined;
}): boolean {
  return !input.paidInFull && !input.clientPartyId;
}

/** How a gallery sale stands: Reserved until paid in full, then Sold; or Cancelled while reserved. */
export type GallerySaleStatus = "reserved" | "sold" | "cancelled";

export const GALLERY_SALE_STATUS_LABELS: Record<GallerySaleStatus, string> = {
  reserved: "Reserved",
  sold: "Sold",
  cancelled: "Cancelled",
};

/** The gallery sale's status from its row: paid in full is Sold, cancelled is Cancelled. */
export function gallerySaleStatus(row: {
  paidInFullAt: Date | string | null;
  cancelledAt: Date | string | null;
}): GallerySaleStatus {
  if (row.paidInFullAt) return "sold";
  if (row.cancelledAt) return "cancelled";
  return "reserved";
}

/**
 * The owner of a gallery order with no LAX account behind it (a walk-in buyer, or a client staff
 * keep a record of who has no account): `gallery:<sale key>`. Nothing signs in as it, no receipt
 * is emailed to it and no Zoho deal or contact is made for it until a client account is attached.
 */
export const GALLERY_SUBJECT_PREFIX = "gallery:";

export function galleryOrderSubject(saleKey: string): string {
  return `${GALLERY_SUBJECT_PREFIX}${saleKey}`;
}

export function isGalleryOrderSubject(subject: string): boolean {
  return (
    subject.startsWith(GALLERY_SUBJECT_PREFIX) && subject.length > GALLERY_SUBJECT_PREFIX.length
  );
}

/** The name on the invoice and the party of a walk-in buyer with no client record. */
export const GALLERY_WALK_IN_BUYER_NAME = "Gallery customer";
