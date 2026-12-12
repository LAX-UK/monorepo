import { describe, expect, it } from "vitest";
import {
  resolveEditionAvailabilityPresentation,
  resolvePortalCustodyStatusPresentation,
  resolvePortalListingStatusPresentation,
  resolvePortalOriginalSaleStatusPresentation,
  resolveShopOrderRefundLine,
  resolveShopOrderStatusPresentation,
} from "./shop-status-presentation.js";

describe("shop status presentation", () => {
  it("maps order statuses", () => {
    expect(resolveShopOrderStatusPresentation("pending_payment")).toMatchObject({
      tone: "info",
      hint: "We are waiting for your payment to clear.",
    });
    expect(resolveShopOrderStatusPresentation("paid").tone).toBe("success");
    expect(resolveShopOrderStatusPresentation("cancelled").tone).toBe("danger");
    expect(resolveShopOrderStatusPresentation("payment_failed").tone).toBe("danger");
  });

  it("labels refunded orders in sentence case", () => {
    expect(resolveShopOrderStatusPresentation("refunded")).toMatchObject({
      label: "Refunded",
      tone: "neutral",
    });
    expect(resolveShopOrderStatusPresentation("partially_refunded")).toMatchObject({
      label: "Partly refunded",
      tone: "warning",
    });
  });

  it("shows the refunded amount only for refunded orders that have one", () => {
    expect(resolveShopOrderRefundLine({ status: "partially_refunded", refundedPence: 4000 })).toBe(
      "£40.00 refunded",
    );
    expect(resolveShopOrderRefundLine({ status: "refunded", refundedPence: 12050 })).toBe(
      "£120.50 refunded",
    );
    expect(resolveShopOrderRefundLine({ status: "refunded" })).toBeNull();
    expect(resolveShopOrderRefundLine({ status: "paid", refundedPence: 0 })).toBeNull();
  });

  it("labels original sale statuses and tolerates unknown values", () => {
    expect(resolvePortalOriginalSaleStatusPresentation("deposit_due")).toEqual({
      label: "Deposit due",
      tone: "warning",
    });
    expect(resolvePortalOriginalSaleStatusPresentation("assigned").label).toBe("Yours");
    expect(resolvePortalOriginalSaleStatusPresentation("future_state").label).toBe("Unknown");
  });

  it("maps edition availability to Available or Sold out only", () => {
    expect(resolveEditionAvailabilityPresentation("available")).toEqual({
      label: "Available",
      tone: "success",
      shape: "dot",
    });
    expect(resolveEditionAvailabilityPresentation("sold_out")).toEqual({
      label: "Sold out",
      tone: "neutral",
      shape: "check",
    });
  });
});

describe("every shop status has a label and a kit tone", () => {
  const KIT_TONES = ["neutral", "info", "success", "warning", "danger"];
  const all = [
    ...(
      [
        "pending_payment",
        "paid",
        "cancelled",
        "expired",
        "payment_failed",
        "partially_refunded",
        "refunded",
      ] as const
    ).map((s) => resolveShopOrderStatusPresentation(s)),
    ...["not_authorised", "authorised", "reserved", "held", "sold", "withdrawn"].map(
      resolvePortalListingStatusPresentation,
    ),
    ...[
      "unprinted",
      "in_production",
      "qc_failed",
      "stored",
      "in_transit",
      "delivered",
      "collected",
      "with_owner",
      "returned",
    ].map(resolvePortalCustodyStatusPresentation),
    ...["reserved", "deposit_due", "invoiced", "paid", "assigned", "cancelled"].map(
      resolvePortalOriginalSaleStatusPresentation,
    ),
    resolveEditionAvailabilityPresentation("available"),
    resolveEditionAvailabilityPresentation("sold_out"),
  ];

  it("has words and a tone the kit badge draws", () => {
    for (const status of all) {
      expect(status.label.length).toBeGreaterThan(0);
      expect(KIT_TONES).toContain(status.tone);
    }
  });
});

describe("status meaning: tone and cue", () => {
  it("shows settled, positive states as success, not in progress", () => {
    expect(resolvePortalCustodyStatusPresentation("with_owner")).toMatchObject({
      label: "With owner",
      tone: "success",
    });
    expect(resolvePortalOriginalSaleStatusPresentation("assigned")).toMatchObject({
      label: "Yours",
      tone: "success",
    });
    expect(resolvePortalOriginalSaleStatusPresentation("reserved").tone).toBe("info");
  });

  it("draws an ended state as done, not as not started", () => {
    const ended = [
      resolveShopOrderStatusPresentation("expired"),
      resolveShopOrderStatusPresentation("refunded"),
      resolvePortalListingStatusPresentation("sold"),
      resolvePortalListingStatusPresentation("withdrawn"),
      resolvePortalCustodyStatusPresentation("returned"),
      resolvePortalOriginalSaleStatusPresentation("cancelled"),
      resolveEditionAvailabilityPresentation("sold_out"),
    ];
    for (const status of ended) expect(status.shape).toBe("check");
  });

  it("draws an on-sale state as in progress, not as done", () => {
    expect(resolvePortalListingStatusPresentation("authorised").shape).toBe("dot");
    expect(resolveEditionAvailabilityPresentation("available").shape).toBe("dot");
  });

  it("leaves a not-started state on the neutral ring", () => {
    expect(resolvePortalListingStatusPresentation("not_authorised").shape).toBeUndefined();
    expect(resolvePortalCustodyStatusPresentation("unprinted").shape).toBeUndefined();
  });
});
