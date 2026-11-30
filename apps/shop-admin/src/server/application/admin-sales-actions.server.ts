"use server";

import type {
  AdminGallerySaleResult,
  AdminPayGallerySaleBody,
  AdminRecordGallerySaleBody,
} from "@auction/shop-contracts";
import { forwardAdminJsonMutation } from "./forward-admin-mutation";

export async function createStockHold(input: {
  editionId: string;
  clientPartyId: string;
  expiresAt: string;
  note?: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "holds",
    method: "POST",
    jsonBody: {
      editionId: input.editionId,
      clientPartyId: input.clientPartyId,
      expiresAt: input.expiresAt,
      ...(input.note ? { note: input.note } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function releaseStockHold(input: { holdId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: `holds/${encodeURIComponent(input.holdId)}/release`,
    method: "POST",
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function recordThirdPartySale(input: {
  editionId: string;
  sellerPartyId: string;
  buyerPartyId: string;
  grossPence: number;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "third-party-sales",
    method: "POST",
    jsonBody: {
      editionId: input.editionId,
      sellerPartyId: input.sellerPartyId,
      buyerPartyId: input.buyerPartyId,
      grossPence: input.grossPence,
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function approveSaleFee(input: { feeId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: `sale-fees/${encodeURIComponent(input.feeId)}/approve`,
    method: "POST",
    jsonBody: { feeId: input.feeId },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function issueOriginalSaleInvoice(input: {
  originalSaleId: string;
  buyerEmail: string;
  buyerName?: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{
    originalSaleId: string;
    status: "invoiced";
    invoiceIssuer: "stripe" | "books";
    stripeInvoiceId: string | null;
    hostedInvoiceUrl: string | null;
  }>({
    bffPath: `original-sales/${encodeURIComponent(input.originalSaleId)}/invoice`,
    method: "POST",
    jsonBody: {
      buyerEmail: input.buyerEmail,
      ...(input.buyerName ? { buyerName: input.buyerName } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function createOriginalSale(input: {
  artworkId: string;
  buyerPartyId: string;
  salePricePence: number;
  reservationExpiresAt?: string;
  idempotencyKey?: string;
}) {
  return forwardAdminJsonMutation<{ id: string; status: string }>({
    bffPath: "original-sales",
    method: "POST",
    jsonBody: {
      artworkId: input.artworkId,
      buyerPartyId: input.buyerPartyId,
      salePricePence: input.salePricePence,
      ...(input.reservationExpiresAt ? { reservationExpiresAt: input.reservationExpiresAt } : {}),
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

/** Sold by LAX in the gallery: a shop order on the gallery channel (design 2.3). */
export async function recordGallerySale(
  input: AdminRecordGallerySaleBody & { idempotencyKey?: string },
) {
  const { idempotencyKey, ...body } = input;
  return forwardAdminJsonMutation<AdminGallerySaleResult>({
    bffPath: "gallery-sales",
    method: "POST",
    jsonBody: body,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });
}

/** Records the payment that completes a Reserved gallery sale: the print is then Sold. */
export async function payGallerySale(
  input: AdminPayGallerySaleBody & { orderId: string; idempotencyKey?: string },
) {
  const { idempotencyKey, orderId, ...body } = input;
  return forwardAdminJsonMutation<AdminGallerySaleResult>({
    bffPath: `gallery-sales/${encodeURIComponent(orderId)}/payment`,
    method: "POST",
    jsonBody: body,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });
}

/** Cancels a Reserved gallery sale: the print goes back on sale. */
export async function cancelGallerySale(input: { orderId: string; idempotencyKey?: string }) {
  return forwardAdminJsonMutation<AdminGallerySaleResult>({
    bffPath: `gallery-sales/${encodeURIComponent(input.orderId)}/cancel`,
    method: "POST",
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}
