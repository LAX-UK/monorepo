import { describe, expect, it } from "vitest";
import { paymentCapturedEventRows } from "./seed-payment-captured.js";

describe("seeded payment capture events", () => {
  it("writes the capture path's event for each payment, dated by when it was captured", () => {
    const capturedAt = new Date("2026-11-10T09:30:00Z");
    const [row] = paymentCapturedEventRows([
      {
        id: "pay-1",
        lotId: "lot-1",
        buyerId: "buyer-1",
        amount: "1250.50",
        sellerLegalEntityId: "seller-1",
        stripeChargeId: "ch_1",
        capturedAt,
      },
    ]);
    expect(row).toMatchObject({
      aggregateType: "payment",
      aggregateId: "pay-1",
      eventType: "payment.captured",
      actingLegalEntityId: "seller-1",
      occurredAt: capturedAt,
      payload: {
        paymentId: "pay-1",
        lotId: "lot-1",
        userId: "buyer-1",
        amountCents: 125_050,
        capturedAt: "2026-11-10T09:30:00.000Z",
        stripeChargeId: "ch_1",
        stripeIntentId: null,
      },
    });
  });
});
