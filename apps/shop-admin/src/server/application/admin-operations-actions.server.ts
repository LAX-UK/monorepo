"use server";

import type {
  AdminGalleryRefund,
  AdminPayoutRefundReview,
  AdminRefundPurpose,
  AdminRefundReason,
  RefundReviewBody,
  RefundReviewResult,
} from "@auction/shop-contracts";
import type { ShopReturnDisposition } from "@auction/shop-domain";
import { forwardAdminJsonMutation } from "./forward-admin-mutation";
import { fetchAdminJson } from "./load-admin-data";

export async function createProductionTask(input: {
  orderLineId: string;
  editionId: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "production/tasks",
    method: "POST",
    jsonBody: { orderLineId: input.orderLineId, editionId: input.editionId },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** Moves the work on a frame sold with a print to its next step. */
export async function updateFramingTask(input: {
  taskId: string;
  status: string;
  expectedVersion: number;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ taskId: string; status: string; version: number }>({
    bffPath: `framing-tasks/${encodeURIComponent(input.taskId)}`,
    method: "PUT",
    jsonBody: { status: input.status, expectedVersion: input.expectedVersion },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function updateFulfilment(input: {
  fulfilmentId: string;
  status: string;
  carrier?: string;
  trackingNumber?: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "fulfilment",
    method: "PATCH",
    jsonBody: {
      fulfilmentId: input.fulfilmentId,
      status: input.status,
      ...(input.carrier !== undefined ? { carrier: input.carrier } : {}),
      ...(input.trackingNumber !== undefined ? { trackingNumber: input.trackingNumber } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function recordFulfilmentPossession(input: {
  fulfilmentId: string;
  status: string;
  possessionAt: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "fulfilment/possession",
    method: "POST",
    jsonBody: {
      fulfilmentId: input.fulfilmentId,
      status: input.status,
      possessionAt: input.possessionAt,
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/**
 * Cancels a line after possession and refunds it. A gallery sale's refund is paid back at the
 * gallery, so it carries how (`galleryRefund`); an online order's goes through Stripe and never does.
 */
export async function cancelOrderAfterPossession(input: {
  orderLineId: string;
  editionId: string;
  galleryRefund?: AdminGalleryRefund;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string; framingRefundPence?: number }>({
    bffPath: "cancellations",
    method: "POST",
    jsonBody: {
      orderLineId: input.orderLineId,
      editionId: input.editionId,
      ...(input.galleryRefund ? { galleryRefund: input.galleryRefund } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** Refunds an order. A gallery sale's refund carries how the gallery paid it back. */
export async function requestOrderRefund(input: {
  orderId: string;
  amountPence: number;
  orderLineId?: string;
  reason?: AdminRefundReason;
  note?: string;
  /** `delivery` refunds the delivery charge; omitted for an item or the order. */
  purpose?: AdminRefundPurpose;
  galleryRefund?: AdminGalleryRefund;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string; framingRefundPence?: number }>({
    bffPath: "refunds",
    method: "POST",
    jsonBody: {
      orderId: input.orderId,
      amountPence: input.amountPence,
      ...(input.orderLineId ? { orderLineId: input.orderLineId } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.note ? { note: input.note } : {}),
      ...(input.purpose ? { purpose: input.purpose } : {}),
      ...(input.galleryRefund ? { galleryRefund: input.galleryRefund } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** Closes a failed refund because a later refund replaced it. */
export async function markRefundReplaced(input: {
  refundId: string;
  replacedByRefundId: string;
  note: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "refunds/replaced",
    method: "POST",
    jsonBody: {
      refundId: input.refundId,
      replacedByRefundId: input.replacedByRefundId,
      note: input.note,
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function retryOrderRefund(input: { refundId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "refunds/retry",
    method: "POST",
    jsonBody: { refundId: input.refundId },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function retryCheckoutCleanup(input: { orderId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: `orders/${encodeURIComponent(input.orderId)}/retry-checkout-cleanup`,
    method: "POST",
    jsonBody: {},
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function settleRefundOutsideLax(input: {
  refundId: string;
  reason: string;
  externalReference: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "refunds/settled-outside",
    method: "POST",
    jsonBody: {
      refundId: input.refundId,
      reason: input.reason,
      externalReference: input.externalReference,
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function markReturnInTransit(input: { returnId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: `returns/${encodeURIComponent(input.returnId)}/in-transit`,
    method: "POST",
    jsonBody: {},
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function receiveReturn(input: {
  returnId: string;
  disposition: ShopReturnDisposition;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: `returns/${encodeURIComponent(input.returnId)}/receive`,
    method: "POST",
    jsonBody: { disposition: input.disposition },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function markPayoutPaid(input: {
  payoutId: string;
  paidReference: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "payouts/mark-paid",
    method: "POST",
    jsonBody: { payoutId: input.payoutId, paidReference: input.paidReference },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** What the refund review shows for one payout: its figures and version, and every refund on it. */
export async function loadPayoutRefundReview(payoutId: string) {
  return fetchAdminJson<AdminPayoutRefundReview>(
    `payouts/${encodeURIComponent(payoutId)}/refund-review`,
  );
}

/**
 * Finance's review of the refunds waiting on a payout. Money moves, so the API asks for a recent
 * sign-in; it refuses with a conflict when the payout or a refund changed since it was loaded.
 */
export async function reviewPayoutRefund(input: {
  payoutId: string;
  body: RefundReviewBody;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<RefundReviewResult>({
    bffPath: `payouts/${encodeURIComponent(input.payoutId)}/refund-review`,
    method: "POST",
    jsonBody: input.body,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}
