import type { AdminOrderDetail } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import {
  DELIVERY_REFUND_TARGET,
  buildOrderTimeline,
  canRefundOrder,
  cancelAfterPossessionDescription,
  cancelledLineBadge,
  deliveryRefundState,
  failedRefunds,
  frameRefundWithPrint,
  framedPrintLabel,
  framesHoldingDispatch,
  framingCanMove,
  framingDueLabel,
  framingRefundState,
  fulfilmentNextOptions,
  lineCancellation,
  lineCancellationRefund,
  orderItemCountLabel,
  orderLineLabel,
  presentFulfilmentStatus,
  presentOrderStatus,
  productionCandidateLines,
  refundFailureMessage,
  refundPurposeMissing,
  refundReviewNotice,
  refundRowContext,
  refundSuccessMessage,
  refundTargetOptions,
  refundTargetRemainingPence,
  refundableRemainingPence,
  replacementRefundOptions,
  settledOutsideNote,
} from "./order-detail.vm";

const LINE_A = "11111111-0000-4000-8000-000000000001";
const LINE_B = "22222222-0000-4000-8000-000000000002";

function order(overrides: Partial<AdminOrderDetail> = {}): AdminOrderDetail {
  return {
    orderId: "d701e66d-0000-4000-8000-000000000000",
    status: "paid",
    fulfilment: "uk_insured_delivery",
    totalPence: 100_000,
    buyerSubjectId: "buyer",
    buyerName: "Robert Thorne",
    buyerEmail: "robert@example.com",
    stripeCheckoutSessionId: null,
    stripePaymentIntentId: null,
    paidAt: "2026-10-14T21:31:00.000Z",
    createdAt: "2026-10-14T21:29:00.000Z",
    lines: [
      {
        orderLineId: LINE_A,
        artworkId: "a1",
        artworkTitle: "Marylebone at dusk",
        productTitle: null,
        sku: null,
        editionId: "e1",
        editionNumber: 12,
        unitPricePence: 60_000,
        sellerPartyId: null,
        production: null,
      },
      {
        orderLineId: LINE_B,
        artworkId: null,
        artworkTitle: null,
        productTitle: "Linen tote",
        sku: "TOTE",
        editionId: null,
        editionNumber: null,
        unitPricePence: 40_000,
        sellerPartyId: null,
        production: null,
      },
    ],
    fulfilmentRecord: null,
    refunds: [],
    activity: [],
    ...overrides,
  };
}

describe("order statuses", () => {
  it("maps each domain status to a label and tone", () => {
    expect(presentOrderStatus("paid")).toEqual({ label: "Paid", tone: "success" });
    expect(presentFulfilmentStatus("in_transit").label).toBe("In transit");
    expect(presentFulfilmentStatus("lost_in_space")).toEqual({
      label: "Lost in space",
      tone: "neutral",
    });
  });
});

describe("refunds", () => {
  it("caps a line refund at the line price less what was already refunded", () => {
    const detail = order({
      refunds: [
        {
          refundId: "r1",
          orderLineId: LINE_A,
          amountPence: 10_000,
          status: "succeeded",
          source: "admin",
          createdAt: "2026-10-15T00:00:00Z",
        },
        {
          refundId: "r2",
          orderLineId: LINE_A,
          amountPence: 5_000,
          status: "failed",
          source: "admin",
          createdAt: "2026-10-15T00:00:00Z",
        },
      ],
    });
    expect(refundableRemainingPence(detail, LINE_A)).toBe(50_000);
    expect(refundableRemainingPence(detail, null)).toBe(90_000);
  });

  it("only offers refunds on paid orders with money left", () => {
    expect(canRefundOrder(order())).toBe(true);
    expect(canRefundOrder(order({ status: "pending_payment" }))).toBe(false);
    expect(
      canRefundOrder(
        order({
          refunds: [
            {
              refundId: "r",
              orderLineId: null,
              amountPence: 100_000,
              status: "pending",
              source: "admin",
              createdAt: "2026-10-15T00:00:00Z",
            },
          ],
        }),
      ),
    ).toBe(false);
  });
});

describe("fulfilmentNextOptions", () => {
  it("offers only the moves the fulfilment rules allow", () => {
    expect(fulfilmentNextOptions("awaiting_dispatch").map((option) => option.value)).toEqual([
      "in_transit",
      "ready_for_collection",
      "in_storage",
      "cancelled",
    ]);
    expect(fulfilmentNextOptions("delivered")).toEqual([]);
    expect(fulfilmentNextOptions("something_new")).toEqual([]);
  });
});

describe("production", () => {
  it("offers lines with an edition and no task yet", () => {
    expect(productionCandidateLines(order()).map((line) => line.orderLineId)).toEqual([LINE_A]);
  });

  it("names lines by title and edition, never by id", () => {
    const [art, tote] = order().lines;
    expect(orderLineLabel(art as AdminOrderDetail["lines"][number])).toBe(
      "Marylebone at dusk, edition 12",
    );
    expect(orderLineLabel(tote as AdminOrderDetail["lines"][number])).toBe("Linen tote");
  });
});

describe("buildOrderTimeline", () => {
  it("merges staff actions with placed and paid, newest first, in sentences", () => {
    const events = buildOrderTimeline(
      order({
        activity: [
          {
            auditId: "a1",
            action: "request_refund",
            targetType: "shop_refund",
            actorSubjectId: "s1",
            actorName: "Maya Okafor",
            createdAt: "2026-10-18T09:45:00.000Z",
            detail: { amountPence: 1500, reason: "damaged_in_transit", note: "Torn" },
          },
          {
            auditId: "a2",
            action: "update_fulfilment",
            targetType: "shop_fulfilment",
            actorSubjectId: "s2",
            actorName: null,
            createdAt: "2026-10-20T10:12:00.000Z",
            detail: { status: "in_transit", carrier: "Royal Mail", trackingNumber: "RM123" },
          },
        ],
      }),
    );
    expect(events.map((event) => event.title)).toEqual([
      "Fulfilment moved to in transit",
      "Refund of £15.00 requested",
      "Paid £1,000.00",
      "Order placed",
    ]);
    expect(events[0]?.actor).toBe("Staff");
    expect(events[0]?.detail).toBe("Tracking Royal Mail RM123");
    expect(events[1]?.detail).toBe("Damaged in transit — Torn");
    expect(events[3]?.actor).toBe("Robert Thorne");
  });
});

describe("timeline entries for returns and outside refunds", () => {
  const entry = (action: string, detail: Record<string, unknown> | null) =>
    buildOrderTimeline(
      order({
        activity: [
          {
            auditId: `a-${action}`,
            action,
            targetType: "shop_refund",
            actorSubjectId: "s1",
            actorName: "Maya Okafor",
            createdAt: "2026-10-30T09:45:00.000Z",
            detail,
          },
        ],
      }),
    )[0];

  it("reads a refund marked as refunded outside lax with its reference and reason", () => {
    const event = entry("refund_settled_outside", {
      amountPence: 6000,
      reference: "re_3Qdashboard",
      reason: "Refunded in the dashboard",
    });
    expect(event?.title).toBe("Refund of £60.00 marked as refunded outside lax");
    expect(event?.detail).toBe("Reference re_3Qdashboard — Refunded in the dashboard");
  });

  it("reads the stages of a return in words", () => {
    expect(entry("return_in_transit", null)?.title).toBe("Return marked in transit");
    expect(entry("return_received", { disposition: "back_on_sale" })?.title).toBe(
      "Return received and put back on sale",
    );
    expect(entry("return_received", { disposition: "withdrawn_damaged" })?.title).toBe(
      "Return received and withdrawn",
    );
  });

  it("says whether a cancelled print is back on sale or has to come back first", () => {
    expect(entry("cancel_after_possession", { stock: "restocked" })?.detail).toContain(
      "back on sale",
    );
    expect(entry("cancel_after_possession", { stock: "awaiting_return" })?.detail).toContain(
      "comes back to the gallery",
    );
  });
});

describe("cancelling an item after possession", () => {
  const cancellation = (
    status: string,
    overrides: Partial<AdminOrderDetail["refunds"][number]> = {},
  ): AdminOrderDetail["refunds"][number] => ({
    refundId: "c1",
    orderLineId: LINE_A,
    amountPence: 60_000,
    status,
    source: "cancellation",
    createdAt: "2026-10-15T00:00:00Z",
    ...overrides,
  });
  const [lineA, lineB] = order().lines as [
    AdminOrderDetail["lines"][number],
    AdminOrderDetail["lines"][number],
  ];

  it("states the refund the system makes, so staff never repeat it", () => {
    expect(lineCancellation(order(), lineA)).toMatchObject({ refundPence: 60_000 });
    const copy = cancelAfterPossessionDescription(60_000, "await_return");
    expect(copy).toContain("refunds £600.00 for this item to the customer's card");
    expect(copy).not.toMatch(/separately/i);
  });

  it("offers no cancellation once the item has been cancelled, whatever its refund's state", () => {
    for (const status of ["pending", "succeeded", "failed"]) {
      expect(lineCancellation(order({ refunds: [cancellation(status)] }), lineA)).toBeNull();
    }
    expect(lineCancellation(order({ refunds: [cancellation("pending")] }), lineB)).toMatchObject({
      refundPence: 40_000,
    });
  });

  it("says what happens to the print: back on sale at once, or tracked as a return", () => {
    expect(cancelAfterPossessionDescription(60_000, "restock_now")).toContain(
      "never left the gallery, so it goes back on sale straight away",
    );
    expect(cancelAfterPossessionDescription(60_000, "await_return")).toContain(
      "goes back on sale when you receive it",
    );
  });

  it("reads the stock outcome from where the item is, and assumes it left when unknown", () => {
    const at = (status: string | null) =>
      order({
        fulfilmentRecord: status
          ? {
              fulfilmentId: "00000000-0000-4000-8000-0000000000f1",
              status,
              option: "uk_insured_delivery",
              carrier: null,
              trackingNumber: null,
              updatedAt: "2026-10-15T00:00:00Z",
            }
          : null,
      });
    expect(lineCancellation(at("in_storage"), lineA)?.stock).toBe("restock_now");
    expect(lineCancellation(at("delivered"), lineA)?.stock).toBe("await_return");
    expect(lineCancellation(at(null), lineA)?.stock).toBe("await_return");
  });

  it("offers no cancellation on an order that is not paid", () => {
    expect(lineCancellation(order({ status: "refunded" }), lineA)).toBeNull();
  });

  it("keeps the whole-order balance clear of a cancelled item whose refund failed", () => {
    const detail = order({ refunds: [cancellation("failed")] });
    expect(refundableRemainingPence(detail, null)).toBe(40_000);
    expect(refundableRemainingPence(detail, LINE_A)).toBe(0);
  });

  it("finds the refund that belongs to a cancelled line and labels it by state", () => {
    const detail = order({ refunds: [cancellation("pending")] });
    expect(lineCancellationRefund(detail, LINE_A)?.refundId).toBe("c1");
    expect(lineCancellationRefund(detail, LINE_B)).toBeNull();
    expect(
      lineCancellationRefund(order({ refunds: [cancellation("cancelled")] }), LINE_A),
    ).toBeNull();
    expect(cancelledLineBadge(cancellation("pending"))).toEqual({
      label: "Cancelled, refund pending",
      tone: "warning",
    });
    expect(cancelledLineBadge(cancellation("succeeded")).label).toBe("Cancelled, refunded");
    expect(cancelledLineBadge(cancellation("failed"))).toEqual({
      label: "Cancelled, refund failed",
      tone: "danger",
    });
  });

  it("says the whole order leaves cancelled items out", () => {
    expect(refundTargetOptions(order())[0]?.description).not.toContain("excluded");
    expect(
      refundTargetOptions(order({ refunds: [cancellation("pending")] }))[0]?.description,
    ).toContain("cancelled items excluded");
  });

  it("describes where a refund came from", () => {
    expect(refundRowContext(cancellation("pending"), lineA)).toContain(
      "Marylebone at dusk, edition 12 · Cancelled after possession",
    );
    expect(refundRowContext(cancellation("pending", { source: "admin" }), undefined)).toContain(
      "Whole order · Refunded by staff",
    );
  });
});

describe("failed refunds", () => {
  it("lists only the refunds waiting for a retry", () => {
    const detail = order({
      refunds: [
        {
          refundId: "f1",
          orderLineId: null,
          amountPence: 1_000,
          status: "failed",
          source: "admin",
          createdAt: "2026-10-15T00:00:00Z",
          failureReason: "charge_already_refunded",
        },
        {
          refundId: "p1",
          orderLineId: null,
          amountPence: 1_000,
          status: "pending",
          source: "admin",
          createdAt: "2026-10-15T00:00:00Z",
        },
      ],
    });
    expect(failedRefunds(detail).map((refund) => refund.refundId)).toEqual(["f1"]);
  });

  it("shows a retried refund on the timeline", () => {
    const events = buildOrderTimeline(
      order({
        activity: [
          {
            auditId: "a1",
            action: "retry_refund",
            targetType: "shop_refund",
            actorSubjectId: "s",
            actorName: "Finance",
            createdAt: "2026-10-16T00:00:00Z",
            detail: { amountPence: 60_000 },
          },
        ],
      }),
    );
    expect(events.find((event) => event.id === "a1")?.title).toBe("Refund of £600.00 sent again");
  });
});

describe("an order put back in the checkout clean-up", () => {
  it("shows on the timeline", () => {
    const events = buildOrderTimeline(
      order({
        activity: [
          {
            auditId: "a2",
            action: "retry_checkout_cleanup",
            targetType: "shop_order",
            actorSubjectId: "s",
            actorName: "Operations",
            createdAt: "2026-10-16T00:00:00Z",
            detail: {},
          },
        ],
      }),
    );
    expect(events.find((event) => event.id === "a2")?.title).toBe(
      "Put back in the checkout clean-up",
    );
  });
});

describe("a refund settled outside lax", () => {
  const settled: AdminOrderDetail["refunds"][number] = {
    refundId: "c9",
    orderLineId: LINE_A,
    amountPence: 60_000,
    status: "succeeded",
    source: "cancellation",
    createdAt: "2026-10-15T00:00:00Z",
    settledOutside: {
      reference: "re_3Qdashboard",
      reason: "Refunded in the dashboard",
      at: "2026-10-30T09:45:00.000Z",
      byName: "Maya Okafor",
    },
  };

  it("names it as refunded outside lax instead of how it was first requested", () => {
    expect(refundRowContext(settled, undefined)).toContain("Refunded outside lax");
  });

  it("notes the reference, who recorded it and why", () => {
    const note = settledOutsideNote(settled);
    expect(note).toContain("Reference re_3Qdashboard");
    expect(note).toContain("Recorded by Maya Okafor");
    expect(note).toContain("Refunded in the dashboard");
    expect(settledOutsideNote({ ...settled, settledOutside: null })).toBeNull();
  });
});

describe("refundFailureMessage", () => {
  it("puts the common Stripe codes in plain words", () => {
    expect(refundFailureMessage("charge_already_refunded")).toBe(
      "The charge was already refunded in Stripe",
    );
    expect(refundFailureMessage("expired_or_canceled_card")).toBe(
      "The card has expired or was closed",
    );
  });

  it("keeps an unknown code visible in a fallback sentence", () => {
    expect(refundFailureMessage("odd_new_code")).toBe("Stripe refused the refund (odd_new_code)");
  });

  it("has a sentence when there is no reason at all", () => {
    expect(refundFailureMessage(null)).toBe("Stripe could not process the refund");
    expect(refundFailureMessage("  ")).toBe("Stripe could not process the refund");
  });
});

describe("a framed print", () => {
  const FRAME = "33333333-0000-4000-8000-000000000003";
  const framed = (overrides: Partial<AdminOrderDetail> = {}) => {
    const base = order();
    return order({
      totalPence: 121_000,
      lines: [
        ...base.lines,
        {
          orderLineId: FRAME,
          artworkId: null,
          artworkTitle: null,
          productTitle: null,
          sku: null,
          editionId: null,
          editionNumber: null,
          unitPricePence: 21_000,
          sellerPartyId: null,
          production: null,
          kind: "framing",
          framing: {
            name: "Natural oak frame",
            forLineId: LINE_A,
            printStarted: true,
            task: {
              taskId: "44444444-0000-4000-8000-000000000004",
              status: "queued",
              dueAt: "2026-11-30T00:00:00.000Z",
              version: 1,
            },
          },
        },
      ],
      ...overrides,
    });
  };
  const frameLine = (detail: AdminOrderDetail) => {
    const line = detail.lines.find((candidate) => candidate.orderLineId === FRAME);
    if (!line) throw new Error("fixture has a frame");
    return line;
  };
  const refund = (status: string, amountPence = 21_000) => ({
    refundId: "r9",
    orderLineId: FRAME,
    amountPence,
    status,
    source: "admin",
    createdAt: "2026-10-15T00:00:00Z",
  });

  it("is named as 'Framing: <option>'", () => {
    expect(orderLineLabel(frameLine(framed()))).toBe("Framing: Natural oak frame");
  });

  it("can be moved on while the order is paid and the frame is not refunded", () => {
    const detail = framed();
    expect(framingCanMove(detail, frameLine(detail))).toBe(true);
  });

  it("cannot be moved on once refunded, or while a refund is pending, or on an unpaid order", () => {
    for (const status of ["succeeded", "pending"]) {
      const detail = framed({ refunds: [refund(status)] });
      expect(framingCanMove(detail, frameLine(detail))).toBe(false);
    }
    const unpaid = framed({ status: "refunded" });
    expect(framingCanMove(unpaid, frameLine(unpaid))).toBe(false);
  });

  it("still can be moved on after a failed refund or a part refund", () => {
    for (const row of [refund("failed"), refund("succeeded", 5_000)]) {
      const detail = framed({ refunds: [row] });
      expect(framingCanMove(detail, frameLine(detail))).toBe(true);
    }
  });

  it("says when the frame is due", () => {
    expect(framingDueLabel("2026-11-30T00:00:00.000Z")).toMatch(/^Due .*30/);
  });

  it("cancelling the print states the frame's refund and the total", () => {
    const detail = framed();
    const line = detail.lines.find((candidate) => candidate.orderLineId === LINE_A);
    if (!line) throw new Error("fixture has a print");
    const cancellation = lineCancellation(detail, line);
    expect(cancellation).toMatchObject({ refundPence: 60_000, framePence: 21_000 });
    const copy = cancelAfterPossessionDescription(60_000, "await_return", 21_000);
    expect(copy).toContain("£600.00 for this item and £210.00 for its frame, £810.00 in all");
    expect(copy).toContain("The frame is not made.");
  });

  it("tells a refunded frame from one waiting for its refund, and from one never refunded", () => {
    const none = framed();
    expect(framingRefundState(none, frameLine(none))).toBeNull();
    const done = framed({ refunds: [refund("succeeded")] });
    expect(framingRefundState(done, frameLine(done))).toBe("refunded");
    const waiting = framed({ refunds: [refund("pending")] });
    expect(framingRefundState(waiting, frameLine(waiting))).toBe("refund_pending");
    const part = framed({ refunds: [refund("succeeded", 5_000)] });
    expect(framingRefundState(part, frameLine(part))).toBeNull();
  });

  it("names the print a frame goes with, so identical frames can be told apart", () => {
    const detail = framed();
    expect(framedPrintLabel(detail, frameLine(detail))).toBe("Marylebone at dusk, edition 12");
    expect(framedPrintLabel(detail, detail.lines[0] as (typeof detail.lines)[number])).toBeNull();
  });

  it("counts items and frames apart", () => {
    expect(orderItemCountLabel(framed())).toBe("2 items · 1 frame");
    expect(orderItemCountLabel(order())).toBe("2 items on this order");
  });

  it("counts the frames still holding the order back from dispatch", () => {
    expect(framesHoldingDispatch(framed())).toBe(1);
    expect(framesHoldingDispatch(framed({ refunds: [refund("succeeded")] }))).toBe(0);
    expect(framesHoldingDispatch(framed({ status: "refunded" }))).toBe(0);
  });

  it("names the print in a frame's refund row", () => {
    const detail = framed({ refunds: [refund("succeeded")] });
    const row = detail.refunds[0];
    if (!row) throw new Error("fixture has a refund");
    expect(refundRowContext(row, frameLine(detail), "Marylebone at dusk, edition 12")).toContain(
      "Framing: Natural oak frame for Marylebone at dusk, edition 12",
    );
  });

  it("states what refunding a print in full also sends: its frame, capped as the server caps it", () => {
    const detail = framed();
    const print = detail.lines.find((candidate) => candidate.orderLineId === LINE_A);
    if (!print) throw new Error("fixture has a print");
    expect(frameRefundWithPrint(detail, print, 60_000)).toEqual({
      framePence: 21_000,
      frameMade: false,
    });
    // A part refund of the print takes no frame.
    expect(frameRefundWithPrint(detail, print, 10_000)).toEqual({
      framePence: 0,
      frameMade: false,
    });
  });

  it("never states more for the frame than is left on the whole order", () => {
    const detail = framed({
      // 70.00 of the 1,210.00 order is already refunded elsewhere; the print line is 600.00.
      totalPence: 80_000,
      refunds: [
        {
          refundId: "r7",
          orderLineId: null,
          amountPence: 10_000,
          status: "succeeded",
          source: "admin",
          createdAt: "2026-10-15T00:00:00Z",
        },
      ],
    });
    const print = detail.lines.find((candidate) => candidate.orderLineId === LINE_A);
    if (!print) throw new Error("fixture has a print");
    const remaining = 60_000;
    const withFrame = frameRefundWithPrint(detail, print, remaining);
    // 80,000 total less 10,000 refunded less the 60,000 print refund leaves 10,000 for the frame.
    expect(withFrame.framePence).toBe(10_000);
  });

  it("knows a frame that has already been made", () => {
    const base = framed();
    const detail = {
      ...base,
      lines: base.lines.map((line) =>
        line.orderLineId === FRAME && line.framing?.task
          ? {
              ...line,
              framing: {
                ...line.framing,
                task: { ...line.framing.task, status: "completed" as const },
              },
            }
          : line,
      ),
    };
    const print = detail.lines.find((candidate) => candidate.orderLineId === LINE_A);
    if (!print) throw new Error("fixture has a print");
    expect(frameRefundWithPrint(detail, print, 60_000).frameMade).toBe(true);
    expect(cancelAfterPossessionDescription(60_000, "await_return", 21_000, true)).toContain(
      "The frame has already been made",
    );
  });

  it("names the frame in the refund toast, with the total the customer gets", () => {
    expect(refundSuccessMessage(30_000, 21_000)).toBe(
      "Refund of £510.00 requested: £300.00 for the item and £210.00 for its frame",
    );
    expect(refundSuccessMessage(30_000)).toBe("Refund of £300.00 requested");
  });
});

describe("refunding delivery", () => {
  const refund = (
    id: string,
    status: "pending" | "succeeded" | "failed" | "cancelled",
    purpose: string,
    amountPence: number,
    orderLineId: string | null = null,
  ): AdminOrderDetail["refunds"][number] => ({
    refundId: id,
    orderLineId,
    amountPence,
    status,
    source: "admin",
    purpose,
    createdAt: "2026-10-15T00:00:00Z",
  });
  const withDelivery = (refunds: AdminOrderDetail["refunds"] = []) =>
    order({ totalPence: 101_200, deliveryPence: 1_200, refunds });

  it("offers Delivery, with what was paid, only when the order had a delivery charge", () => {
    const ids = (detail: AdminOrderDetail) => refundTargetOptions(detail).map((o) => o.id);
    expect(ids(withDelivery())).toEqual(["", DELIVERY_REFUND_TARGET, LINE_A, LINE_B]);
    expect(refundTargetOptions(withDelivery())[1]).toEqual({
      id: DELIVERY_REFUND_TARGET,
      label: "Delivery (£12.00 paid)",
    });
    expect(ids(order())).toEqual(["", LINE_A, LINE_B]);
    expect(ids(order({ deliveryPence: 0 }))).toEqual(["", LINE_A, LINE_B]);
  });

  it("counts pending and paid delivery refunds, not failed or cancelled ones", () => {
    expect(deliveryRefundState(withDelivery())).toEqual({ paidPence: 1_200, leftPence: 1_200 });
    expect(deliveryRefundState(withDelivery([refund("a", "succeeded", "delivery", 500)]))).toEqual({
      paidPence: 1_200,
      leftPence: 700,
    });
    expect(
      deliveryRefundState(
        withDelivery([
          refund("a", "failed", "delivery", 1_200),
          refund("b", "cancelled", "delivery", 1_200),
          refund("c", "pending", "goodwill", 1_200),
        ]),
      ),
    ).toEqual({ paidPence: 1_200, leftPence: 1_200 });
  });

  it("does not count a delivery refund Stripe reversed, as the server does not", () => {
    const reversed = { ...refund("a", "succeeded", "delivery", 1_200), reversed: true };
    expect(deliveryRefundState(withDelivery([reversed]))).toEqual({
      paidPence: 1_200,
      leftPence: 1_200,
    });
    expect(refundTargetOptions(withDelivery([reversed]))[1]).toEqual({
      id: DELIVERY_REFUND_TARGET,
      label: "Delivery (£12.00 paid)",
    });
  });

  it("offers a replacement only if it is as large as the failed refund and replaced nothing else", () => {
    const at = (id: string, status: "failed" | "pending", amount: number, day: number) => ({
      ...refund(id, status, "item", amount),
      createdAt: `2026-10-${10 + day}T00:00:00Z`,
    });
    const detail = withDelivery([
      at("failed", "failed", 3_000, 0),
      at("small", "pending", 2_000, 1),
      at("same", "pending", 3_000, 2),
      {
        ...at("closed", "failed", 3_000, 0),
        status: "cancelled",
        replacedBy: {
          refundId: "taken",
          amountPence: 3_000,
          createdAt: null,
          note: null,
          at: "2026-10-12T00:00:00Z",
          byName: null,
        },
      },
      at("taken", "pending", 3_000, 3),
    ]);
    const options = replacementRefundOptions(detail, "failed");
    const reason = (id: string) => options.find((o) => o.id === id)?.disabledReason;
    expect(reason("small")).toBe("Smaller than the £30.00 refund it would replace.");
    expect(reason("taken")).toBe("Already replaced another refund.");
    expect(reason("same")).toBeUndefined();
  });

  it("says how much delivery is left, and locks Delivery once it is refunded in full", () => {
    expect(
      refundTargetOptions(withDelivery([refund("a", "pending", "delivery", 500)]))[1],
    ).toMatchObject({ description: "£7.00 left to refund" });
    expect(
      refundTargetOptions(withDelivery([refund("a", "pending", "delivery", 1_200)]))[1],
    ).toMatchObject({ disabledReason: "Delivery has been refunded in full" });
  });

  it("never offers more delivery than is left on the order", () => {
    const refunded = withDelivery([refund("a", "succeeded", "goodwill", 101_000)]);
    expect(deliveryRefundState(refunded).leftPence).toBe(200);
    expect(refundTargetRemainingPence(refunded, DELIVERY_REFUND_TARGET)).toBe(200);
  });

  it("reads the remainder for the whole order, delivery and an item", () => {
    const detail = withDelivery([refund("a", "succeeded", "delivery", 1_200)]);
    expect(refundTargetRemainingPence(detail, "")).toBe(100_000);
    expect(refundTargetRemainingPence(detail, DELIVERY_REFUND_TARGET)).toBe(0);
    expect(refundTargetRemainingPence(detail, LINE_A)).toBe(60_000);
  });

  it("names a delivery or goodwill refund in the Refunds list and the timeline", () => {
    const line = (r: AdminOrderDetail["refunds"][number]) => refundRowContext(r, undefined);
    expect(line(refund("a", "succeeded", "delivery", 1_200))).toMatch(/^Delivery · /);
    expect(line(refund("b", "succeeded", "goodwill", 1_200))).toMatch(/^Whole order, goodwill · /);
    expect(line(refund("c", "succeeded", "whole_order", 1_200))).toMatch(/^Whole order · /);
    const timeline = buildOrderTimeline({
      ...withDelivery(),
      activity: [
        {
          auditId: "u1",
          action: "request_refund",
          targetType: "shop_refund",
          actorSubjectId: "s",
          actorName: "R. Patel",
          createdAt: "2026-10-15T10:00:00Z",
          detail: { amountPence: 1_200, purpose: "delivery" },
        },
        {
          auditId: "u2",
          action: "refund_replaced",
          targetType: "shop_refund",
          actorSubjectId: "s",
          actorName: "R. Patel",
          createdAt: "2026-10-15T11:00:00Z",
          detail: { amountPence: 6_000, replacedByAmountPence: 6_000, note: "Sent again" },
        },
        {
          auditId: "u3",
          action: "refund_replaced",
          targetType: "shop_refund",
          actorSubjectId: "s",
          actorName: "R. Patel",
          createdAt: "2026-10-15T12:00:00Z",
          detail: {},
        },
      ],
    });
    expect(timeline.map((event) => event.title)).toEqual(
      expect.arrayContaining([
        "Delivery refund of £12.00 requested",
        "Refund of £60.00 replaced by another refund of £60.00",
        "A refund was replaced by another refund",
      ]),
    );
    expect(timeline.find((event) => event.id === "u2")?.detail).toBe("Sent again");
  });
});

describe("refund review on the timeline", () => {
  it("shows the sentence the API recorded", () => {
    const summary =
      "Refund reviewed: £60.00 off Mira Hale's payout, £12.00 paid by LAX with a change: Damaged in transit";
    const timeline = buildOrderTimeline({
      ...order({}),
      activity: [
        {
          auditId: "r1",
          action: "refund_reviewed",
          targetType: "shop_order",
          actorSubjectId: "s",
          actorName: "R. Patel",
          createdAt: "2026-10-16T10:00:00Z",
          detail: { summary },
        },
      ],
    });
    expect(timeline.find((event) => event.id === "r1")?.title).toBe(summary);
  });
});

describe("refundPurposeMissing", () => {
  const base = { target: "", amountPence: 3_000, reason: "damaged_in_transit" as const };

  it("catches part of the whole order with no goodwill reason", () => {
    expect(refundPurposeMissing({ ...base, remainingPence: 9_200 })).toBe(true);
    expect(refundPurposeMissing({ ...base, reason: null, remainingPence: 9_200 })).toBe(true);
  });

  it("lets goodwill, an item, delivery, and everything that is left through", () => {
    expect(refundPurposeMissing({ ...base, reason: "goodwill", remainingPence: 9_200 })).toBe(
      false,
    );
    expect(refundPurposeMissing({ ...base, target: LINE_A, remainingPence: 9_200 })).toBe(false);
    expect(
      refundPurposeMissing({ ...base, target: DELIVERY_REFUND_TARGET, remainingPence: 9_200 }),
    ).toBe(false);
    expect(refundPurposeMissing({ ...base, amountPence: 9_200, remainingPence: 9_200 })).toBe(
      false,
    );
  });

  it("says nothing while the amount is missing or invalid", () => {
    expect(refundPurposeMissing({ ...base, amountPence: null, remainingPence: 9_200 })).toBe(false);
    expect(refundPurposeMissing({ ...base, amountPence: 0, remainingPence: 9_200 })).toBe(false);
  });
});

describe("the refund review notice", () => {
  const MIRA = { payoutId: "11111111-1111-4111-8111-111111111111", payeeName: "Mira Hale" };
  const THEO = { payoutId: "22222222-2222-4222-8222-222222222222", payeeName: "Theo Marsh" };

  it("says nothing when no payout waits for review", () => {
    expect(refundReviewNotice({}, { canReview: true })).toBeNull();
    expect(refundReviewNotice({ payoutsToReview: [] }, { canReview: true })).toBeNull();
  });

  it("tells a reviewer, and links to the payout with its dialog", () => {
    expect(refundReviewNotice({ payoutsToReview: [MIRA] }, { canReview: true })).toEqual({
      title: "The artist's payout is on hold until the refund is reviewed.",
      actions: [
        {
          payoutId: MIRA.payoutId,
          label: "Review refund",
          href: `/payouts?view=refund_review&payout=${MIRA.payoutId}&review=1`,
        },
      ],
    });
  });

  it("tells everyone else where finance reviews it, with no action", () => {
    expect(refundReviewNotice({ payoutsToReview: [MIRA] }, { canReview: false })).toEqual({
      title:
        "The artist's payout is on hold until the refund is reviewed. Finance reviews it in Payouts.",
      actions: [],
    });
  });

  it("names the payee on each action when several payouts wait", () => {
    const notice = refundReviewNotice({ payoutsToReview: [MIRA, THEO] }, { canReview: true });
    expect(notice?.title).toBe("The artists' payouts are on hold until the refunds are reviewed.");
    expect(notice?.actions.map((action) => action.label)).toEqual([
      "Review refund for Mira Hale",
      "Review refund for Theo Marsh",
    ]);
  });
});
