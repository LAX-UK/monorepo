import type { BasketView, CheckoutSession, OrderSummary } from "@auction/shop-contracts";
import type { DeliveryQuoteRequestResult } from "@auction/shop-contracts";
import {
  basketLineMaxQuantity,
  carrierTrackingUrl,
  computeMerchandiseSubtotal,
  orderProblemWindow,
  pence,
} from "@auction/shop-domain";
import type { DeliveryQuoteRequestOutcome } from "../application/delivery-quote-request/delivery-quote-request.service.js";
import { orderRecordVat } from "../application/order-vat.js";
import type {
  BasketRecord,
  CheckoutOrderResult,
  OrderRecord,
} from "../application/ports/commerce.ports.js";

export function presentBasket(
  record: BasketRecord,
  options: { editionOrderLimit: number | null },
): BasketView {
  const merchandiseSubtotalPence = computeMerchandiseSubtotal(
    record.lines.map((line) => ({
      unitPricePence: pence(line.unitPricePence),
      quantity: line.quantity,
    })),
  );
  // Framing is charged for each print on a line, and only while its option can still be bought.
  const framingSubtotalPence = record.lines.reduce(
    (sum, line) => (line.framing?.available ? sum + line.framing.pricePence * line.quantity : sum),
    0,
  );
  return {
    basketId: record.basketId,
    expiresAt: record.expiresAt.toISOString(),
    merchandiseSubtotalPence,
    ...(framingSubtotalPence > 0 ? { framingSubtotalPence } : {}),
    lines: record.lines.map((line) => {
      const priceChanged =
        line.livePricePence !== null && line.livePricePence !== line.unitPricePence;
      return {
        lineId: line.lineId,
        artworkSlug: line.artworkSlug,
        artworkTitle: line.artworkTitle,
        productVariantId: line.productVariantId,
        productSlug: line.productSlug,
        productTitle: line.productTitle,
        variantSku: line.variantSku,
        unitPricePence: line.unitPricePence,
        quantity: line.quantity,
        soldOut: line.sellableCount < 1,
        priceChanged,
        previousUnitPricePence: priceChanged ? line.unitPricePence : null,
        currentUnitPricePence: priceChanged ? line.livePricePence : null,
        editionYear: line.editionYear ?? null,
        outOfStock: line.quantity > line.sellableCount,
        imageUrl: line.imageUrl,
        artistName: line.artistName,
        artistSlug: line.artistSlug,
        editionSize: line.editionSize,
        editionLine: line.editionLine,
        orderLimit: line.artworkId ? options.editionOrderLimit : null,
        maxQuantity: basketLineMaxQuantity({
          orderLimit: line.artworkId ? options.editionOrderLimit : null,
          sellableCount: line.sellableCount,
        }),
        ...(line.framing ? { framing: line.framing } : {}),
      };
    }),
  };
}

/** What the buyer is told when they ask for a delivery quote, as the storefront reads it. */
export function presentDeliveryQuoteOutcome(
  outcome: DeliveryQuoteRequestOutcome,
): DeliveryQuoteRequestResult {
  switch (outcome.kind) {
    case "quote_requested":
      return {
        outcome: "quote_requested",
        orderReference: outcome.request.orderReference,
        holdUntil: outcome.request.holdUntil.toISOString(),
        regionId: outcome.request.regionId,
        country: outcome.request.country,
      };
    case "pay_now":
      return { outcome: "pay_now", checkoutUrl: outcome.session.checkoutUrl };
    case "not_delivered":
      return { outcome: "not_delivered", country: outcome.country };
  }
}

export function presentCheckoutSession(result: CheckoutOrderResult): CheckoutSession {
  return {
    orderId: result.orderId,
    checkoutUrl: result.checkoutUrl,
    expiresAt: result.expiresAt.toISOString(),
  };
}

const iso = (date: Date | null): string | null => (date ? date.toISOString() : null);

export function presentOrder(record: OrderRecord, now: Date = new Date()): OrderSummary {
  const vat = orderRecordVat(record);
  const window = orderProblemWindow({
    status: record.status,
    paidAt: record.paidAt,
    refundPeriodEndsAt: record.refundPeriodEndsAt,
    possessionAt: record.progress?.possessionAt ?? null,
    now,
  });
  const progress = record.progress;
  return {
    orderId: record.orderId,
    reference: record.reference,
    status: record.status,
    fulfilment: record.fulfilment,
    merchandiseSubtotalPence: record.merchandiseSubtotalPence,
    framingSubtotalPence: record.framingSubtotalPence,
    fulfilmentSurchargePence: record.fulfilmentSurchargePence,
    totalPence: record.totalPence,
    refundedPence: record.refundedPence,
    createdAt: record.createdAt.toISOString(),
    paidAt: iso(record.paidAt),
    checkoutExpiresAt: record.status === "pending_payment" ? iso(record.checkoutExpiresAt) : null,
    vatIncludedPence: vat ? vat.vatPence : null,
    vatRateBp: vat?.rateBp ?? null,
    deliveryAddress: record.deliveryAddress
      ? {
          ...(record.deliveryAddress.recipientName
            ? { recipientName: record.deliveryAddress.recipientName }
            : {}),
          line1: record.deliveryAddress.line1,
          ...(record.deliveryAddress.line2 ? { line2: record.deliveryAddress.line2 } : {}),
          city: record.deliveryAddress.city,
          postcode: record.deliveryAddress.postcode,
          country: record.deliveryAddress.country,
        }
      : null,
    progress: progress
      ? {
          status: progress.status,
          carrier: progress.carrier,
          trackingNumber: progress.trackingNumber,
          trackingUrl: carrierTrackingUrl(progress.carrier, progress.trackingNumber),
          productionStartedAt: iso(progress.productionStartedAt),
          dispatchedAt: iso(progress.dispatchedAt),
          readyForCollectionAt: iso(progress.readyForCollectionAt),
          possessionAt: iso(progress.possessionAt),
          cancelledAt: iso(progress.cancelledAt),
        }
      : null,
    refunds: record.refunds.map((refund) => ({
      amountPence: refund.amountPence,
      kind: refund.source === "cancellation" ? "cancellation" : "refund",
      status: refund.status,
      requestedAt: refund.requestedAt.toISOString(),
      refundedAt: iso(refund.refundedAt),
    })),
    problemReport: { open: window.open, endsAt: iso(window.endsAt) },
    invoiceAvailable: record.paidAt !== null && record.invoiceNumber !== null,
    invoiceNumber: record.invoiceNumber,
    problemReports: record.problemReports.map((at) => ({ reportedAt: at.toISOString() })),
    // Only a gallery sale carries it, so an online order's answer is as it was.
    ...(record.soldInGallery ? { soldInGallery: true } : {}),
    ...(record.status === "pending_payment" && record.deliveryQuote
      ? {
          deliveryQuote: {
            status: record.deliveryQuote.status,
            country: record.deliveryQuote.country,
            pricePence: record.deliveryQuote.pricePence,
            carrier: record.deliveryQuote.carrier,
            service: record.deliveryQuote.service,
            leadTimeNote: record.deliveryQuote.leadTimeNote,
            holdUntil: record.deliveryQuote.holdUntil.toISOString(),
            paymentOpen: record.deliveryQuote.paymentOpen,
          },
        }
      : {}),
    lines: record.lines.map((line) => ({
      orderLineId: line.orderLineId,
      artworkSlug: line.artworkSlug,
      artworkTitle: line.artworkTitle,
      productVariantId: line.productVariantId,
      productSlug: line.productSlug,
      productTitle: line.productTitle,
      variantSku: line.variantSku,
      editionNumber: line.editionNumber,
      editionSize: line.editionSize,
      editionSummary: line.editionSummary,
      kind: line.kind,
      framingName: line.framingName,
      framingForLineId: line.framingForLineId,
      framingFor: line.framingFor,
      framingDetail: line.framingDetail,
      artistName: line.artistName,
      unitPricePence: line.unitPricePence,
      imageUrl: line.imageUrl,
    })),
  };
}
