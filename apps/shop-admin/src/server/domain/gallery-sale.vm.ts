import { LONDON_TIME_ZONE, dayOffset } from "@auction/datetime";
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
  type GalleryPaymentProblem,
  checkGalleryPayment,
  galleryReservationNeedsClient,
} from "@auction/shop-domain";
import { formatStaffMoney } from "@auction/staff-ui";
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
  /** The prints listing, with its listing price (Base_Price) when it has one. */
  print: { id: string; label: string; pricePence?: number | null } | null;
  pricePence: number | null;
  client: { id: string; label: string } | null;
  fulfilment: AdminGallerySaleFulfilment | null;
  paidInFull: "yes" | "no" | null;
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string;
};

export type GallerySaleErrors = Partial<
  Record<
    | "print"
    | "price"
    | "client"
    | "fulfilment"
    | "paidInFull"
    | "paymentMethod"
    | "paymentReference",
    string
  >
>;

export type GallerySaleCheck =
  | { ok: true; body: AdminRecordGallerySaleBody }
  | { ok: false; errors: GallerySaleErrors };

/** shop-domain's payment problem, in staff's words for the method chosen. */
function paymentProblemMessage(
  problem: GalleryPaymentProblem,
  method: AdminGalleryPaymentMethod | null,
): string {
  if (problem.field === "paymentMethod") return "Choose how the buyer paid.";
  const label = (galleryReferenceLabel(method) ?? "reference").toLowerCase();
  return problem.code === "too_long"
    ? `Enter the ${label} in ${GALLERY_PAYMENT_REFERENCE_MAX_LENGTH} characters or fewer.`
    : `Enter the ${label}, so finance can match the payment.`;
}

/**
 * The payment fields alone: used by the sale form and by "Record full payment". The rule is
 * shop-domain's `checkGalleryPayment`, the one shop-api applies; only the words are LAX Admin's.
 */
export function checkGalleryPaymentFields(input: {
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string;
}):
  | { ok: true; paymentMethod: AdminGalleryPaymentMethod; paymentReference: string | null }
  | { ok: false; errors: Pick<GallerySaleErrors, "paymentMethod" | "paymentReference"> } {
  const checked = checkGalleryPayment(input);
  if (checked.ok) return checked;
  const errors: Pick<GallerySaleErrors, "paymentMethod" | "paymentReference"> = {};
  for (const problem of checked.problems) {
    errors[problem.field] = paymentProblemMessage(problem, input.paymentMethod);
  }
  return { ok: false, errors };
}

/**
 * What the amount field says under its label: the listing price of the print chosen, and a warning
 * when the amount typed differs from it, since VAT and the invoice follow the amount.
 */
export function galleryPriceDescription(
  listingPence: number | null | undefined,
  amountPence: number | null,
): string {
  const base = "In pounds, VAT included, as on LAX Shop.";
  if (typeof listingPence !== "number") return base;
  const listing = formatStaffMoney(listingPence);
  if (amountPence !== null && amountPence !== listingPence) {
    return `Differs from the listing price of ${listing}. Check it: the invoice and VAT follow this amount.`;
  }
  return `${base} Listing price ${listing}.`;
}

/**
 * Checks the gallery sale form and builds the request. The client is optional for a sale paid in
 * full (a walk-in buyer) and required for a Reserved one, so someone can be chased for payment;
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
  if (
    values.paidInFull === "no" &&
    galleryReservationNeedsClient({ paidInFull: false, clientPartyId: values.client?.id })
  ) {
    errors.client =
      "Choose the client the print is reserved for. A walk-in buyer pays in full there and then.";
  }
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

/**
 * Where a gallery sale stands for staff, refunds included: a Sold sale whose order was refunded
 * reads Refunded or Partly refunded, since the sale's own row only knows it was paid in full.
 */
export function gallerySaleStanding(row: {
  status: string;
  gallerySale: { status: AdminGallerySaleStatus } | null | undefined;
}): string | null {
  const sale = row.gallerySale;
  if (!sale) return null;
  if (sale.status === "sold" && row.status === "refunded") return "Refunded";
  if (sale.status === "sold" && row.status === "partially_refunded") return "Partly refunded";
  return GALLERY_SALE_STATUS_LABELS[sale.status];
}

/** "Reserved today", "Reserved 1 day", "Reserved 12 days": how long a Reserved sale has held its print. */
export function galleryReservedFor(createdAt: string, now: Date): string {
  const days = Math.max(0, -dayOffset(new Date(createdAt), now, LONDON_TIME_ZONE));
  if (days === 0) return "Reserved today";
  return `Reserved ${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * The second line of the Orders list's "Sold in" cell for a gallery sale: how long a Reserved sale
 * has held the print (nobody else can buy it meanwhile), or how a Sold one was paid, with a refund
 * named first.
 */
export function gallerySoldInDetail(
  row: {
    status: string;
    createdAt: string;
    gallerySale:
      | {
          status: AdminGallerySaleStatus;
          paymentMethod: AdminGalleryPaymentMethod | null;
          paymentReference: string | null;
        }
      | null
      | undefined;
  },
  now: Date,
): string | null {
  const sale = row.gallerySale;
  if (!sale) return null;
  if (sale.status === "reserved") return galleryReservedFor(row.createdAt, now);
  const standing = gallerySaleStanding(row);
  const payment = galleryPaymentSummary(sale);
  if (sale.status === "sold" && standing !== GALLERY_SALE_STATUS_LABELS.sold) {
    return payment ? `${standing} · ${payment}` : standing;
  }
  return payment ?? standing;
}
