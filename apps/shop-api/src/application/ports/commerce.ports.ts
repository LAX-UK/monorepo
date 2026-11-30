import type { BasketLineFraming } from "@auction/shop-contracts";
import type {
  ShopFulfilmentOption,
  ShopFulfilmentStatus,
  ShopOrderStatus,
} from "@auction/shop-domain";
import type { CatalogueCursor } from "../catalogue-cursor.js";

export type BasketOwner =
  | { kind: "anonymous"; tokenHash: string }
  | { kind: "subject"; identitySubjectId: string };

export type BasketLineRecord = {
  lineId: string;
  artworkId: string | null;
  artworkSlug: string | null;
  artworkTitle: string | null;
  productVariantId: string | null;
  productSlug: string | null;
  productTitle: string | null;
  variantSku: string | null;
  unitPricePence: number;
  livePricePence: number | null;
  quantity: number;
  sellableCount: number;
  imageUrl: string | null;
  artistName: string | null;
  artistSlug: string | null;
  /** The run's size, for a limited edition line; null for merchandise, an open edition or a proof. */
  editionSize: number | null;
  /** The shared contract's wording for the print ("Limited edition of 24 · Hand-signed"); null for merchandise. */
  editionLine: string | null;
  /** The year the artwork was made; null when unrecorded or for merchandise. */
  editionYear?: number | null;
  /** The framing option chosen for this print, null for unframed. */
  framingOptionId?: string | null;
  /** That option as the shopper sees it, priced; null for unframed. */
  framing?: BasketLineFraming | null;
  /** The frame's price the shopper was shown; null until stamped. Checkout compares it with today's. */
  framingPricePence?: number | null;
};

export type BasketRecord = {
  basketId: string;
  owner: BasketOwner;
  expiresAt: Date;
  lines: BasketLineRecord[];
};

export type ShopDeliveryAddress = {
  recipientName?: string;
  line1: string;
  line2?: string;
  city: string;
  postcode: string;
  country: string;
};

export type CheckoutOrderInput = {
  /** The order's owner: the shopper's subject, or the guest owner value for a guest order. */
  subject: string;
  /** Set for a guest order: the guest, and the anonymous basket that must be theirs. */
  guest?: { guestCustomerId: string; basketTokenHash: string };
  basketId: string;
  fulfilment: ShopFulfilmentOption;
  idempotencyKey: string;
  successUrl: string;
  cancelUrl: string;
  deliveryAddress?: ShopDeliveryAddress;
  deliveryPhone?: string;
  /**
   * Delivery outside the UK at a region's fixed rate, as assessed from the delivery regions: the
   * country it was assessed for and the rate to charge. Absent for every other order.
   */
  outsideUk?: { country: string; regionId: string; pricePence: number };
  /**
   * Express checkout (GAP-49): the order is paid through this Elements-mode Checkout Session, the
   * one the shopper confirmed in the wallet sheet, instead of a new hosted page. The session must
   * have been opened for this basket; the order is bound to it and its total checked against it.
   */
  express?: { sessionId: string; shipping: ExpressShippingDetails };
};

/** The full address a wallet gives on confirm, checked as a UK address; Stripe needs it on the session. */
export type ExpressShippingDetails = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  postcode: string;
  country: "GB";
};

export type CheckoutOrderResult = {
  orderId: string;
  checkoutUrl: string;
  expiresAt: Date;
};

export type ShopDeliveryAddressRecord = {
  recipientName?: string;
  line1: string;
  line2?: string;
  city: string;
  postcode: string;
  country: string;
};

export type OrderLineRecord = {
  orderLineId: string;
  artworkSlug: string | null;
  artworkTitle: string | null;
  artistName: string | null;
  productVariantId: string | null;
  productSlug: string | null;
  productTitle: string | null;
  variantSku: string | null;
  /** Null unless the order is paid and still holds the edition (see `holdsEdition`). */
  editionNumber: number | null;
  /** Editions in the run; null for merchandise. */
  editionSize: number | null;
  /**
   * What the buyer reads about the print ("No. 7 of 24 · Hand-signed"), from the facts kept at
   * payment. Null for merchandise and for prints with no recorded facts.
   */
  editionSummary: string | null;
  /** The same print as one invoice detail: "Limited edition of 24, no. 7, signed by hand". */
  editionInvoiceDetail: string | null;
  /** A frame sold with a print is its own line; everything else is goods. */
  kind: "goods" | "framing";
  /** The frame's name as sold, for a framing line; null otherwise. */
  framingName: string | null;
  /** The print line a frame goes with; null for goods. */
  framingForLineId: string | null;
  /** The print a frame goes with ("Tide line, no. 7"); null otherwise. */
  framingFor: string | null;
  /** The frame's mount and glazing as sold; null otherwise. */
  framingDetail: string | null;
  unitPricePence: number;
  /** The rate recorded when the line was sold; null when no VAT policy was configured. */
  vatRateBp: number | null;
  /** The VAT the line's price includes, as stored when it was sold. */
  vatPence: number | null;
  /** The artwork's primary image; null for merchandise or a work without one. */
  imageUrl: string | null;
};

export type OrderProgressRecord = {
  status: ShopFulfilmentStatus;
  carrier: string | null;
  trackingNumber: string | null;
  productionStartedAt: Date | null;
  dispatchedAt: Date | null;
  readyForCollectionAt: Date | null;
  possessionAt: Date | null;
  cancelledAt: Date | null;
};

export type OrderRefundRecord = {
  amountPence: number;
  source: "admin" | "cancellation" | "stripe_dashboard";
  status: "pending" | "succeeded";
  requestedAt: Date;
  /** When Stripe confirmed it; null while pending. */
  refundedAt: Date | null;
};

/** The delivery quote on an order for an address outside the UK. */
export type OrderDeliveryQuoteRecord = {
  status: "requested" | "quoted" | "accepted";
  /** ISO 3166-1 alpha-2. */
  country: string;
  pricePence: number | null;
  carrier: string | null;
  service: string | null;
  leadTimeNote: string | null;
  /** Until when the print is held for this quote. */
  holdUntil: Date;
  /** Whether the buyer can pay outside the UK yet. */
  paymentOpen: boolean;
};

export type OrderRecord = {
  orderId: string;
  /** "LAX-S-10482". */
  reference: string;
  /** "LAX-INV-000124", issued when the order was paid; null before. */
  invoiceNumber: string | null;
  status: ShopOrderStatus;
  fulfilment: ShopFulfilmentOption;
  merchandiseSubtotalPence: number;
  /** The framing sold with the prints; part of the total, apart from the items. */
  framingSubtotalPence: number;
  fulfilmentSurchargePence: number;
  /** VAT included in the delivery charge, as stored; null when no VAT was recorded. */
  fulfilmentVatPence: number | null;
  totalPence: number;
  /** Sum of refunds Stripe has confirmed for this order. */
  refundedPence: number;
  lines: OrderLineRecord[];
  createdAt: Date;
  paidAt: Date | null;
  checkoutExpiresAt: Date | null;
  /** When the cancellation period ends; null until delivery or collection is recorded. */
  refundPeriodEndsAt: Date | null;
  deliveryAddress: ShopDeliveryAddressRecord | null;
  progress: OrderProgressRecord | null;
  /** Pending and confirmed refunds, oldest first. Failed and withdrawn ones are left out. */
  refunds: OrderRefundRecord[];
  /** When the shopper reported a problem on this order, oldest first. */
  problemReports: Date[];
  /** Set on an order whose delivery is being quoted; absent otherwise. */
  deliveryQuote?: OrderDeliveryQuoteRecord | null;
  /**
   * A print sold in the gallery and recorded by staff. While it is Reserved (unpaid) the buyer pays
   * the gallery, never online, so it is no checkout in progress. Absent means an online order.
   */
  soldInGallery?: boolean;
};

export const DEFAULT_ORDER_LIST_LIMIT = 50;
export const MAX_ORDER_LIST_LIMIT = 50;

export type ListOrdersInput = {
  limit: number;
  cursor?: CatalogueCursor | null;
};

export type ListOrdersResult = {
  items: OrderRecord[];
  nextCursor?: CatalogueCursor;
};

export type UpsertBasketLineInput =
  | {
      owner: BasketOwner;
      artworkSlug: string;
      quantity: number;
      /** A framing option to choose, null to go unframed; left out, the line keeps its framing. */
      framingOptionId?: string | null | undefined;
    }
  | { owner: BasketOwner; productVariantId: string; quantity: number };

export interface BasketRepository {
  getBasket(owner: BasketOwner): Promise<BasketRecord | null>;
  addOrUpdateLine(input: UpsertBasketLineInput): Promise<BasketRecord>;
  removeLine(input: { owner: BasketOwner; lineId: string }): Promise<BasketRecord>;
  /** Chooses, changes or clears the framing on a print in the basket. */
  setLineFraming(input: {
    owner: BasketOwner;
    lineId: string;
    framingOptionId: string | null;
  }): Promise<BasketRecord>;
  /** A line in both baskets keeps the larger quantity, so signing in never doubles a limited edition. */
  mergeBaskets(input: {
    from: BasketOwner;
    to: { kind: "subject"; identitySubjectId: string };
  }): Promise<BasketRecord>;
}

export interface CheckoutWriter {
  createCheckoutOrder(input: CheckoutOrderInput): Promise<CheckoutOrderResult>;
  resumeCheckoutOrder(input: {
    subject: string;
    orderId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutOrderResult>;
  cancelCheckoutOrder(input: { subject: string; orderId: string }): Promise<void>;
}

export interface OrderReader {
  listOrders(subject: string, input: ListOrdersInput): Promise<ListOrdersResult>;
  getOrder(subject: string, orderId: string): Promise<OrderRecord | null>;
  /** The buyer's name and email from their LAX profile, for the invoice. */
  getCustomerProfile(subject: string): Promise<{ name: string | null; email: string | null }>;
}

export type CommerceRepository = BasketRepository & CheckoutWriter & OrderReader;

export type HostedCheckoutLineItem = {
  title: string;
  description: string;
  quantity: number;
  unitAmountPence: number;
  imageUrl?: string | null;
};

export interface PaymentCheckoutGateway {
  createHostedCheckout(input: {
    orderId: string;
    /** "LAX-S-10482"; recorded in the session and payment metadata for staff. */
    orderReference?: string;
    totalPence: number;
    successUrl: string;
    cancelUrl: string;
    expiresAt: Date;
    lines: HostedCheckoutLineItem[];
    fulfilmentSurchargePence: number;
    customerEmail?: string | null;
    /** Distinguishes a replacement session for the same order (after a repricing). */
    sessionRevision?: string;
  }): Promise<{ checkoutUrl: string; sessionId: string; paymentIntentId: string | null }>;
  resolveHostedCheckout(input: {
    orderId: string;
    sessionId: string;
  }): Promise<{ checkoutUrl: string }>;
  /**
   * What a Checkout Session was paid, when Stripe shows it paid in pounds; null when it was not
   * paid, is not Stripe's to read, or cannot be read. Used to settle a session whose payment
   * event never reached us.
   */
  retrievePaidCheckout(input: { orderId: string; sessionId: string }): Promise<{
    amountTotalPence: number;
    paymentIntentId: string | null;
    livemode: boolean;
    paidAt: Date;
  } | null>;
  expireHostedCheckout(input: {
    orderId: string;
    sessionId: string;
  }): Promise<
    | { kind: "expired" }
    | { kind: "already_complete" }
    | { kind: "not_expirable" }
    | { kind: "async_pending" }
  >;
}
