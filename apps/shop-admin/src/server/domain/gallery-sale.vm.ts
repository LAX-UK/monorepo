import type {
  AdminGalleryPaymentMethod,
  AdminGallerySaleFulfilment,
  AdminGallerySaleStatus,
  AdminOrderChannel,
  AdminRecordGallerySaleBody,
} from "@auction/shop-contracts";
import {
  GALLERY_PAYMENT_METHOD_LABELS,
  GALLERY_PAYMENT_REFERENCE_LABELS,
  GALLERY_PAYMENT_REFERENCE_MAX_LENGTH,
  GALLERY_SALE_STATUS_LABELS,
  galleryPaymentNeedsReference,
} from "@auction/shop-domain";
import { checkSaleAmount } from "./sales-records.vm";

/*
 * Sold by LAX in the gallery (design: docs/design/zoho-catalogue-master.md, 2.3): the words and
 * the form rules of a gallery print sale in LAX Admin. The payment rules are shop-domain's, the
 * same ones shop-api applies, so the form never accepts what the API would refuse.
 */

export { GALLERY_PAYMENT_METHOD_LABELS, GALLERY_SALE_STATUS_LABELS };

export const GALLERY_PAYMENT_OPTIONS: ReadonlyArray<{
  value: AdminGalleryPaymentMethod;
  label: string;
}> = (["card_terminal", "bank_transfer", "cash"] as const).map((value) => ({
  value,
  label: GALLERY_PAYMENT_METHOD_LABELS[value],
}));

/** Where the buyer takes the print from, in the order staff are used to. */
export const GALLERY_FULFILMENT_OPTIONS: ReadonlyArray<{
  value: AdminGallerySaleFulfilment;
  label: string;
}> = [
  { value: "collect_new_cavendish", label: "New Cavendish Street" },
  { value: "collect_brunswick", label: "Brunswick" },
];

/** The reference's label for a method; cash has none. */
export function galleryReferenceLabel(method: AdminGalleryPaymentMethod | null): string | null {
  return method ? GALLERY_PAYMENT_REFERENCE_LABELS[method] : null;
}

/** Where an order was made, as staff say it. */
export const ORDER_CHANNEL_LABELS: Record<AdminOrderChannel, string> = {
  shop: "LAX Shop",
  art: "lax.art",
  gallery: "Gallery",
};

export type GallerySaleFormValues = {
  print: { id: string; label: string } | null;
  pricePence: number | null;
  client: { id: string; label: string } | null;
  fulfilment: AdminGallerySaleFulfilment | null;
  paidInFull: "yes" | "no" | null;
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string;
};

export type GallerySaleErrors = Partial<
  Record<
    "print" | "price" | "fulfilment" | "paidInFull" | "paymentMethod" | "paymentReference",
    string
  >
>;

export type GallerySaleCheck =
  | { ok: true; body: AdminRecordGallerySaleBody }
  | { ok: false; errors: GallerySaleErrors };

/** The payment fields alone: used by the sale form and by "Record full payment". */
export function checkGalleryPaymentFields(input: {
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string;
}):
  | { ok: true; paymentMethod: AdminGalleryPaymentMethod; paymentReference: string | null }
  | { ok: false; errors: Pick<GallerySaleErrors, "paymentMethod" | "paymentReference"> } {
  if (!input.paymentMethod) {
    return { ok: false, errors: { paymentMethod: "Choose how the buyer paid." } };
  }
  if (!galleryPaymentNeedsReference(input.paymentMethod)) {
    return { ok: true, paymentMethod: input.paymentMethod, paymentReference: null };
  }
  const reference = input.paymentReference.trim();
  const label = (galleryReferenceLabel(input.paymentMethod) ?? "reference").toLowerCase();
  if (!reference) {
    return {
      ok: false,
      errors: { paymentReference: `Enter the ${label}, so finance can match the payment.` },
    };
  }
  if (reference.length > GALLERY_PAYMENT_REFERENCE_MAX_LENGTH) {
    return {
      ok: false,
      errors: {
        paymentReference: `Enter the ${label} in ${GALLERY_PAYMENT_REFERENCE_MAX_LENGTH} characters or fewer.`,
      },
    };
  }
  return { ok: true, paymentMethod: input.paymentMethod, paymentReference: reference };
}

/**
 * Checks the gallery sale form and builds the request. The client is optional (a walk-in buyer);
 * how the buyer paid is asked only when the sale is paid in full, since until then the print is
 * Reserved and the payment is recorded later.
 */
export function checkGallerySale(
  values: GallerySaleFormValues & { priceTyped: boolean },
): GallerySaleCheck {
  const errors: GallerySaleErrors = {};
  if (!values.print) errors.print = "Choose the print that was sold.";
  const price = checkSaleAmount(values.pricePence, values.priceTyped, "amount the buyer pays");
  if (!price.ok) errors.price = price.message;
  if (!values.fulfilment) errors.fulfilment = "Choose the gallery the print is collected from.";
  if (!values.paidInFull) errors.paidInFull = "Say whether the buyer has paid in full.";
  const payment =
    values.paidInFull === "yes"
      ? checkGalleryPaymentFields(values)
      : { ok: true as const, paymentMethod: null, paymentReference: null };
  if (!payment.ok) Object.assign(errors, payment.errors);
  if (
    Object.keys(errors).length > 0 ||
    !values.print ||
    !price.ok ||
    !values.fulfilment ||
    !values.paidInFull ||
    !payment.ok
  ) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    body: {
      artworkId: values.print.id,
      unitPricePence: price.pence,
      clientPartyId: values.client?.id ?? null,
      paidInFull: values.paidInFull === "yes",
      paymentMethod: payment.paymentMethod,
      paymentReference: payment.paymentReference,
      fulfilment: values.fulfilment,
    },
  };
}

/** What the toast says once the sale is recorded or paid. */
export function gallerySaleOutcome(result: {
  orderReference: string;
  status: AdminGallerySaleStatus;
  printLabel: string | null;
  editionNumber: number | null;
}): string {
  const print = result.printLabel
    ? `print ${result.printLabel}`
    : result.editionNumber !== null
      ? `print number ${result.editionNumber}`
      : "the print";
  if (result.status === "sold")
    return `Gallery sale ${result.orderReference} recorded: ${print} sold`;
  if (result.status === "reserved") {
    return `Gallery sale ${result.orderReference} recorded: ${print} reserved until paid in full`;
  }
  return `Gallery sale ${result.orderReference} cancelled: ${print} is back on sale`;
}

/** "Card terminal · T-0042": how a gallery order was paid, for the orders list and the CSV. */
export function galleryPaymentSummary(sale: {
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string | null;
}): string | null {
  if (!sale.paymentMethod) return null;
  const method = GALLERY_PAYMENT_METHOD_LABELS[sale.paymentMethod];
  return sale.paymentReference ? `${method} · ${sale.paymentReference}` : method;
}
