import type { OrderStatus } from "@auction/shop-contracts";
import type {
  EditionCustodyStatus,
  EditionListingStatus,
  ShopOriginalSaleStatus,
} from "@auction/shop-domain";
import { formatGbpPence } from "@auction/shop-portal/vm";
import type { StatusBadgeShape, StatusBadgeTone } from "@auction/ui/lax/status-badge";

export type ShopStatusPresentation = {
  label: string;
  tone: StatusBadgeTone;
  /** The cue; omitted, the kit draws the tone's default. */
  shape?: StatusBadgeShape;
  hint?: string;
};

export type ShopOrderStatus = OrderStatus;

const ORDER_STATUS: Record<ShopOrderStatus, ShopStatusPresentation> = {
  pending_payment: {
    label: "Pending payment",
    tone: "info",
    hint: "We are waiting for your payment to clear.",
  },
  paid: { label: "Paid", tone: "success" },
  cancelled: {
    label: "Cancelled",
    tone: "danger",
    hint: "This order was cancelled before payment completed.",
  },
  expired: {
    label: "Expired",
    tone: "neutral",
    shape: "check",
    hint: "The reservation window closed and the editions were released.",
  },
  payment_failed: {
    label: "Payment failed",
    tone: "danger",
    hint: "Your payment did not go through. Nothing was charged.",
  },
  partially_refunded: {
    label: "Partly refunded",
    tone: "warning",
    hint: "Part of this order has been refunded to your original payment method.",
  },
  refunded: {
    label: "Refunded",
    tone: "neutral",
    shape: "check",
    hint: "This order has been refunded to your original payment method.",
  },
};

/** "£40.00 refunded" for an order that has been refunded in whole or part; null otherwise. */
export function resolveShopOrderRefundLine(order: {
  status: ShopOrderStatus;
  refundedPence?: number;
}): string | null {
  if (order.status !== "refunded" && order.status !== "partially_refunded") return null;
  if (!order.refundedPence) return null;
  return `${formatGbpPence(order.refundedPence)} refunded`;
}

export type EditionAvailabilityKind = "available" | "sold_out";

const EDITION_AVAILABILITY: Record<EditionAvailabilityKind, ShopStatusPresentation> = {
  available: { label: "Available", tone: "success", shape: "dot" },
  sold_out: { label: "Sold out", tone: "neutral", shape: "check" },
};

export function resolveShopOrderStatusPresentation(
  status: ShopOrderStatus,
): ShopStatusPresentation {
  return ORDER_STATUS[status];
}

/** Public availability is only ever "Available" or "Sold out"; there is no low-stock tier. */
export function resolveEditionAvailabilityPresentation(
  state: EditionAvailabilityKind,
): ShopStatusPresentation {
  return EDITION_AVAILABILITY[state];
}

const PORTAL_LISTING_STATUS: Record<EditionListingStatus, ShopStatusPresentation> = {
  not_authorised: { label: "Not authorised", tone: "neutral" },
  authorised: { label: "Authorised for sale", tone: "success", shape: "dot" },
  reserved: { label: "Reserved", tone: "info" },
  held: { label: "On hold", tone: "warning" },
  sold: { label: "Sold", tone: "neutral", shape: "check" },
  withdrawn: { label: "Withdrawn", tone: "neutral", shape: "check" },
};

const PORTAL_CUSTODY_STATUS: Record<EditionCustodyStatus, ShopStatusPresentation> = {
  unprinted: { label: "Unprinted", tone: "neutral" },
  in_production: { label: "In production", tone: "info" },
  qc_failed: { label: "QC failed", tone: "danger" },
  stored: { label: "Stored at LAX", tone: "neutral" },
  in_transit: { label: "In transit", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  collected: { label: "Collected", tone: "success" },
  with_owner: { label: "With owner", tone: "success" },
  returned: { label: "Returned", tone: "neutral", shape: "check" },
};

const unknownPortalStatus: ShopStatusPresentation = { label: "Unknown", tone: "neutral" };

export function resolvePortalListingStatusPresentation(
  listingStatus: string,
): ShopStatusPresentation {
  if (listingStatus in PORTAL_LISTING_STATUS) {
    return PORTAL_LISTING_STATUS[listingStatus as EditionListingStatus];
  }
  return unknownPortalStatus;
}

export function resolvePortalCustodyStatusPresentation(
  custodyStatus: string,
): ShopStatusPresentation {
  if (custodyStatus in PORTAL_CUSTODY_STATUS) {
    return PORTAL_CUSTODY_STATUS[custodyStatus as EditionCustodyStatus];
  }
  return unknownPortalStatus;
}

const PORTAL_ORIGINAL_SALE_STATUS: Record<ShopOriginalSaleStatus, ShopStatusPresentation> = {
  reserved: { label: "Reserved", tone: "info" },
  deposit_due: { label: "Deposit due", tone: "warning" },
  invoiced: { label: "Invoiced", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  assigned: { label: "Yours", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral", shape: "check" },
};

export function resolvePortalOriginalSaleStatusPresentation(
  status: string,
): ShopStatusPresentation {
  if (status in PORTAL_ORIGINAL_SALE_STATUS) {
    return PORTAL_ORIGINAL_SALE_STATUS[status as ShopOriginalSaleStatus];
  }
  return unknownPortalStatus;
}
