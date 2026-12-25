import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";

/**
 * LAX Admin › Record a sale made outside the shop › Sold by LAX in the gallery (design:
 * docs/design/zoho-catalogue-master.md, 2.3). A gallery sale is a shop order on the `gallery`
 * sales channel; these are the requests that make, pay and cancel one.
 */

export const ADMIN_GALLERY_PAYMENT_METHODS = ["card_terminal", "bank_transfer", "cash"] as const;
export type AdminGalleryPaymentMethod = (typeof ADMIN_GALLERY_PAYMENT_METHODS)[number];

/** Where the buyer takes the print from: the two galleries, as an online order collects. */
export const ADMIN_GALLERY_SALE_FULFILMENTS = [
  "collect_new_cavendish",
  "collect_brunswick",
] as const;
export type AdminGallerySaleFulfilment = (typeof ADMIN_GALLERY_SALE_FULFILMENTS)[number];

export const ADMIN_GALLERY_SALE_STATUSES = ["reserved", "sold", "cancelled"] as const;
export type AdminGallerySaleStatus = (typeof ADMIN_GALLERY_SALE_STATUSES)[number];

const PaymentMethodSchema = Type.Union(
  ADMIN_GALLERY_PAYMENT_METHODS.map((method) => Type.Literal(method)),
);
/** Null first: the API coerces types, and a string first would turn a null into "". */
const PaymentReferenceSchema = Type.Union([Type.Null(), Type.String({ maxLength: 200 })]);

export const AdminRecordGallerySaleBodySchema = Type.Object({
  artworkId: Type.String({ format: "uuid" }),
  /** What the buyer pays for the print, in pence, VAT included. */
  unitPricePence: Type.Integer({ minimum: 1 }),
  /** Null for a walk-in buyer with no client record. */
  clientPartyId: Type.Union([Type.String({ format: "uuid" }), Type.Null()]),
  /** True: paid in full now, the print is Sold. False: Reserved until the payment is recorded. */
  paidInFull: Type.Boolean(),
  paymentMethod: Type.Union([PaymentMethodSchema, Type.Null()]),
  paymentReference: PaymentReferenceSchema,
  fulfilment: Type.Union(ADMIN_GALLERY_SALE_FULFILMENTS.map((option) => Type.Literal(option))),
});
export type AdminRecordGallerySaleBody = Static<typeof AdminRecordGallerySaleBodySchema>;

export const AdminPayGallerySaleBodySchema = Type.Object({
  paymentMethod: PaymentMethodSchema,
  paymentReference: PaymentReferenceSchema,
});
export type AdminPayGallerySaleBody = Static<typeof AdminPayGallerySaleBodySchema>;

/**
 * How the gallery paid back a gallery sale's buyer: a refund or a cancellation of one is paid at
 * the gallery, never through Stripe, so it is recorded as settled with its own method and
 * reference. Required on a refund of a gallery order and refused on any other.
 */
export const AdminGalleryRefundSchema = Type.Object({
  method: PaymentMethodSchema,
  reference: Type.Optional(PaymentReferenceSchema),
});
export type AdminGalleryRefund = Static<typeof AdminGalleryRefundSchema>;

export const AdminGallerySaleResultSchema = Type.Object({
  orderId: Type.String({ format: "uuid" }),
  orderReference: Type.String(),
  status: Type.Union(ADMIN_GALLERY_SALE_STATUSES.map((status) => Type.Literal(status))),
  /** The print LAX allocated ("7/24"), once paid; null before and for an unnumbered run. */
  printLabel: Type.Union([Type.String(), Type.Null()]),
  editionNumber: Type.Union([Type.Integer(), Type.Null()]),
});
export type AdminGallerySaleResult = Static<typeof AdminGallerySaleResultSchema>;
