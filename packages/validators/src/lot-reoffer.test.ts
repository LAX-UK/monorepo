import { BIDDER_REOFFER_STATUSES } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  acceptReofferBodySchema,
  bidderReofferPriceSchema,
  bidderReofferViewSchema,
  declineReofferBodySchema,
  recordSellerAnswerBodySchema,
  sellerReofferAnswerBodySchema,
  sellerReofferViewSchema,
  sendReofferBodySchema,
  staffReofferSchema,
  withdrawReofferBodySchema,
} from "./lot-reoffer.js";

const sellerView = {
  id: "r1",
  lotId: "l1",
  lotTitle: "The Winter Study",
  lotNumber: 2,
  lotEndedAt: "2026-10-29T18:00:00.000Z",
  status: "awaiting_seller",
  consentStatus: "requested",
  offerMinor: 82_000_00,
  proceeds: {
    offerSaleMinor: 102_500_00,
    offerProceedsMinor: 97_375_00,
    originalHammerMinor: 88_000_00,
    originalProceedsMinor: 104_500_00,
    commissionBps: 1500,
  },
  reserveMinor: 85_000_00,
  belowReserve: true,
  answerDueAt: "2026-11-16T17:00:00.000Z",
  answeredAt: null,
  answeredBy: null,
  declinePreference: null,
  offerEndsAt: null,
  soldAt: null,
};

/** The lines today's invoice carries: the hammer and the buyer's premium, nothing else. */
const price = {
  hammerMinor: 82_000_00,
  buyersPremiumMinor: 20_500_00,
  vatOnPremiumMinor: null,
  vatOnLotMinor: null,
  artistsResaleRightMinor: null,
  totalMinor: 102_500_00,
};

const bidderView = {
  id: "r1",
  lotId: "l1",
  lotTitle: "The Winter Study",
  lotNumber: 2,
  saleId: "s1",
  lotImage: "https://media.example/winter-study.jpg",
  lotEndedAt: "2026-10-29T17:00:00.000Z",
  status: "offered",
  price,
  endsAt: "2026-11-13T17:00:00.000Z",
  respondedAt: null,
  invoiceDueAt: null,
};

describe("send body", () => {
  it("defaults to three days and allows 1 to 7", () => {
    expect(sendReofferBodySchema.parse({})).toEqual({ offerDays: 3 });
    expect(sendReofferBodySchema.parse({ offerDays: 7 }).offerDays).toBe(7);
    expect(sendReofferBodySchema.parse({ offerDays: 1 }).offerDays).toBe(1);
  });
  it("refuses other lengths and unknown fields", () => {
    for (const offerDays of [0, 8, 2.5]) {
      expect(sendReofferBodySchema.safeParse({ offerDays }).success).toBe(false);
    }
    expect(sendReofferBodySchema.safeParse({ offerDays: 3, price: 1 }).success).toBe(false);
  });
});

describe("staff notes", () => {
  it("requires a note when recording the seller's answer or withdrawing", () => {
    expect(recordSellerAnswerBodySchema.safeParse({ answer: "given" }).success).toBe(false);
    expect(recordSellerAnswerBodySchema.safeParse({ answer: "given", note: "  " }).success).toBe(
      false,
    );
    expect(
      recordSellerAnswerBodySchema.safeParse({ answer: "refused", note: "By phone" }).success,
    ).toBe(true);
    expect(recordSellerAnswerBodySchema.safeParse({ answer: "lapsed", note: "x" }).success).toBe(
      false,
    );
    expect(withdrawReofferBodySchema.safeParse({}).success).toBe(false);
  });

  it("takes the seller's preference on a refusal only", () => {
    const refused = { answer: "refused", note: "By phone", declinePreference: "later_sale" };
    expect(recordSellerAnswerBodySchema.safeParse(refused).success).toBe(true);
    expect(recordSellerAnswerBodySchema.safeParse({ ...refused, answer: "given" }).success).toBe(
      false,
    );
    expect(
      recordSellerAnswerBodySchema.safeParse({ ...refused, declinePreference: "sell_it" }).success,
    ).toBe(false);
  });
});

describe("seller answer", () => {
  it("is a yes with no preference, or a no that says what to do with the lot", () => {
    expect(sellerReofferAnswerBodySchema.safeParse({ answer: "given" }).success).toBe(true);
    expect(
      sellerReofferAnswerBodySchema.safeParse({
        answer: "refused",
        declinePreference: "talk_to_us",
      }).success,
    ).toBe(true);
    expect(sellerReofferAnswerBodySchema.safeParse({ answer: "refused" }).success).toBe(false);
    expect(
      sellerReofferAnswerBodySchema.safeParse({ answer: "given", declinePreference: "later_sale" })
        .success,
    ).toBe(false);
  });
});

describe("bidder accept and decline", () => {
  it("accepting needs the terms ticked and the total the page showed", () => {
    const shown = { termsAccepted: true, expectedTotalMinor: 102_500_00 };
    expect(acceptReofferBodySchema.safeParse(shown).success).toBe(true);
    expect(acceptReofferBodySchema.safeParse({ ...shown, termsAccepted: false }).success).toBe(
      false,
    );
    expect(acceptReofferBodySchema.safeParse({ termsAccepted: true }).success).toBe(false);
    expect(acceptReofferBodySchema.safeParse({}).success).toBe(false);
    expect(acceptReofferBodySchema.safeParse({ ...shown, price: 1 }).success).toBe(false);
  });

  it("the total shown is whole, non-negative pence", () => {
    for (const expectedTotalMinor of [-1, 1.5, "102500", null]) {
      expect(
        acceptReofferBodySchema.safeParse({ termsAccepted: true, expectedTotalMinor }).success,
      ).toBe(false);
    }
  });

  it("declining takes an optional trimmed reason of up to 500 characters", () => {
    expect(declineReofferBodySchema.parse({})).toEqual({});
    expect(declineReofferBodySchema.parse({ reason: "  Too late  " })).toEqual({
      reason: "Too late",
    });
    expect(declineReofferBodySchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
    expect(declineReofferBodySchema.safeParse({ reason: "x", other: 1 }).success).toBe(false);
  });
});

describe("bidder price", () => {
  it("adds up", () => {
    expect(bidderReofferPriceSchema.safeParse(price).success).toBe(true);
  });

  it("adds up for a lot that carries VAT and the Artist's Resale Right", () => {
    const withAll = {
      hammerMinor: 10_000_00,
      buyersPremiumMinor: 2_500_00,
      vatOnPremiumMinor: 500_00,
      vatOnLotMinor: 2_000_00,
      artistsResaleRightMinor: 400_00,
      totalMinor: 15_400_00,
    };
    expect(bidderReofferPriceSchema.safeParse(withAll).success).toBe(true);
    expect(bidderReofferPriceSchema.safeParse({ ...withAll, totalMinor: 15_000_00 }).success).toBe(
      false,
    );
  });

  it("adds up for a lot with no buyer's premium line", () => {
    expect(
      bidderReofferPriceSchema.safeParse({
        ...price,
        buyersPremiumMinor: null,
        totalMinor: price.hammerMinor,
      }).success,
    ).toBe(true);
  });

  it("names every line, null when the invoice has none, never leaves one out", () => {
    const { vatOnPremiumMinor: _omitted, ...withoutVat } = price;
    expect(bidderReofferPriceSchema.safeParse(withoutVat).success).toBe(false);
  });

  it("refuses a total that does not match its lines", () => {
    expect(
      bidderReofferPriceSchema.safeParse({ ...price, totalMinor: price.totalMinor + 1 }).success,
    ).toBe(false);
  });
});

describe("member-safe views", () => {
  it("accept their own fields", () => {
    expect(sellerReofferViewSchema.safeParse(sellerView).success).toBe(true);
    expect(bidderReofferViewSchema.safeParse(bidderView).success).toBe(true);
  });

  it("let the seller's view leave out the money for a member who does not see the payouts", () => {
    expect(sellerReofferViewSchema.safeParse({ ...sellerView, proceeds: null }).success).toBe(true);
    const { proceeds: _money, ...withoutKey } = sellerView;
    expect(sellerReofferViewSchema.safeParse(withoutKey).success).toBe(false);
    const flat = { ...withoutKey, proceeds: null, estimatedProceedsMinor: 1 };
    expect(sellerReofferViewSchema.safeParse(flat).success).toBe(false);
  });

  it("reject staff fields and the other party's identity", () => {
    const leaks = [
      { claimableShortfall: { hammerDifferenceMinor: 0, premiumLostMinor: 0, totalMinor: 0 } },
      { bidder: { userId: "u", legalEntityId: "e" } },
      { skippedBidders: [] },
      { defaultingBuyerId: "u" },
      { sellerLegalEntityId: "e" },
    ];
    for (const leak of leaks) {
      expect(sellerReofferViewSchema.safeParse({ ...sellerView, ...leak }).success).toBe(false);
      expect(bidderReofferViewSchema.safeParse({ ...bidderView, ...leak }).success).toBe(false);
    }
  });

  it("carry no staff-only key in their shape", () => {
    const keys = Object.keys(sellerReofferViewSchema.shape);
    for (const forbidden of [
      "claimableShortfall",
      "bidder",
      "skippedBidders",
      "premiumLostMinor",
    ]) {
      expect(keys).not.toContain(forbidden);
    }
  });

  it("tell the seller how an answer reached us, and no more than that", () => {
    const answered = {
      ...sellerView,
      answeredAt: "2026-11-12T10:00:00.000Z",
      answeredBy: "recorded_by_staff",
      declinePreference: "later_sale",
    };
    expect(sellerReofferViewSchema.safeParse(answered).success).toBe(true);
    // Staff-only channels never reach a seller.
    expect(
      sellerReofferViewSchema.safeParse({ ...answered, answeredBy: "house_stock" }).success,
    ).toBe(false);
  });

  it("show the bidder only bidder-side statuses", () => {
    for (const status of BIDDER_REOFFER_STATUSES) {
      expect(bidderReofferViewSchema.safeParse({ ...bidderView, status }).success).toBe(true);
    }
    for (const status of [
      "awaiting_seller",
      "ready",
      "seller_declined",
      "seller_lapsed",
      "expired",
    ]) {
      expect(bidderReofferViewSchema.safeParse({ ...bidderView, status }).success).toBe(false);
    }
  });
});

describe("staff view", () => {
  const price = {
    hammerMinor: 82_000_00,
    buyersPremiumMinor: 20_500_00,
    vatOnPremiumMinor: 4_100_00,
    vatOnLotMinor: null,
    artistsResaleRightMinor: null,
    totalMinor: 106_600_00,
  };
  const view = {
    id: "r1",
    lotId: "l1",
    sequence: 1,
    status: "ready",
    consentStatus: "given",
    bidder: { userId: "u2", legalEntityId: "e2", accountName: "Northbank Gallery" },
    offerMinor: 82_000_00,
    price,
    sourceBidId: "bid-2",
    bidPlacedAt: "2026-10-23T18:11:00.000Z",
    originalHammerMinor: 88_000_00,
    estimatedProceedsMinor: 72_160_00,
    reserveMinor: null,
    belowReserve: false,
    consentDueAt: null,
    consent: {
      channel: "workspace",
      requestedAt: "2026-11-10T10:30:00.000Z",
      remindedAt: null,
      answeredAt: "2026-11-11T09:02:00.000Z",
      answeredByName: "Priya Shah",
      note: null,
      declinePreference: null,
    },
    createdAt: "2026-11-10T10:30:00.000Z",
    createdByName: "Eleanor Pereira",
    offerSentAt: null,
    offerEndsAt: null,
    respondedAt: null,
    declineReason: null,
    closeReason: null,
    closedByName: null,
    invoiceId: null,
    claimableShortfall: {
      hammerDifferenceMinor: 6_000_00,
      premiumLostMinor: 22_000_00,
      totalMinor: 28_000_00,
    },
    skippedBidders: [
      { userId: "u3", legalEntityId: "e3", amountMinor: 90_000_00, reason: "suspended" },
    ],
  };

  it("carries the shortfall, the bidder by name, the price lines and who answered", () => {
    const parsed = staffReofferSchema.safeParse(view);
    expect(parsed.success).toBe(true);
  });

  it("refuses a price whose total is not the sum of its lines", () => {
    expect(
      staffReofferSchema.safeParse({ ...view, price: { ...price, totalMinor: 1 } }).success,
    ).toBe(false);
  });
});

describe("Re-invoice contracts", () => {
  const invoiceId = "7f3a0a52-0b8e-4a63-b7a9-3c2a4b1f0d11";

  it("asks for a reason and for a real invoice id", async () => {
    const { reinvoiceBodySchema, invoiceIdParamSchema } = await import("./admin-lot.js");
    expect(reinvoiceBodySchema.parse({ reason: "  Paid by transfer  " })).toEqual({
      reason: "Paid by transfer",
    });
    expect(reinvoiceBodySchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(reinvoiceBodySchema.safeParse({ reason: "x".repeat(1001) }).success).toBe(false);
    expect(invoiceIdParamSchema.safeParse({ invoiceId: "not-a-uuid" }).success).toBe(false);
    expect(invoiceIdParamSchema.parse({ invoiceId })).toEqual({ invoiceId });
  });

  it("reads each state the card can be in", async () => {
    const { reinvoiceStatusSchema } = await import("./admin-lot.js");
    for (const status of [
      {
        state: "available",
        canAct: true,
        invoiceId,
        creditedInvoiceNumber: null,
        lotTitle: "Lot",
        buyerAccountName: null,
        totalMinor: 100,
        lateMoneyMinor: 100,
      },
      { state: "not_available", canAct: true, invoiceId, code: "offer_open", reason: "Open." },
      // The reduced answer for someone without finance access: the state, nothing else.
      { state: "available", canAct: false, invoiceId },
      { state: "not_available", canAct: false, invoiceId },
      { state: "done", canAct: false, invoiceId, newInvoiceId: invoiceId, newInvoiceNumber: "N-1" },
      {
        state: "not_available",
        canAct: true,
        invoiceId,
        code: "late_money_overpaid",
        reason: "More than the invoice.",
      },
      {
        state: "not_available",
        canAct: true,
        invoiceId,
        code: "late_money_held",
        reason: "This money is on hold. Clear the hold before re-invoicing.",
      },
      {
        state: "not_available",
        canAct: true,
        invoiceId,
        code: "late_money_refunded",
        reason: "This money was refunded.",
      },
      ...(
        [
          "late_money_refund_pending",
          "late_money_part_refunded",
          "late_money_refund_open",
          "late_money_account_blocked",
        ] as const
      ).map((code) => ({ state: "not_available", canAct: true, invoiceId, code, reason: "Why." })),
      { state: "done", canAct: true, invoiceId, newInvoiceId: invoiceId, newInvoiceNumber: null },
    ]) {
      expect(reinvoiceStatusSchema.safeParse(status).success).toBe(true);
    }
    // Whatever a reduced answer is given beyond the state is dropped, not passed on.
    expect(
      reinvoiceStatusSchema.parse({
        state: "available",
        canAct: false,
        invoiceId,
        buyerAccountName: "Collector Ltd",
        lateMoneyMinor: 100,
        totalMinor: 100,
        reason: "Why.",
      }),
    ).toEqual({ state: "available", canAct: false, invoiceId });
    expect(
      reinvoiceStatusSchema.parse({
        state: "not_available",
        canAct: false,
        invoiceId,
        code: "late_money_overpaid",
        reason: "More than the invoice.",
      }),
    ).toEqual({ state: "not_available", canAct: false, invoiceId });
    // An answer from before late money was read says nothing arrived.
    expect(
      reinvoiceStatusSchema.parse({
        state: "available",
        canAct: true,
        invoiceId,
        creditedInvoiceNumber: null,
        lotTitle: "Lot",
        buyerAccountName: null,
        totalMinor: 100,
      }),
    ).toMatchObject({ lateMoneyMinor: null });
    expect(
      reinvoiceStatusSchema.safeParse({
        state: "not_available",
        canAct: true,
        invoiceId,
        code: "x",
        reason: "",
      }).success,
    ).toBe(false);
  });

  it("reads the cancelled invoice's id on the buyer default, and none from an older answer", async () => {
    const { staffBuyerDefaultSchema } = await import("./lot-reoffer.js");
    const base = {
      id: "d1",
      recordedAt: "2026-11-10T10:12:00.000Z",
      recordedByName: null,
      reason: "No payment",
      outcome: "returned_to_inventory",
      originalHammerMinor: 100,
      wonAt: "2026-10-29T18:42:00.000Z",
      buyerRestricted: false,
      buyerUserId: "u1",
      buyerAccountName: null,
      voidedInvoiceNumber: null,
      voidedInvoiceTotalMinor: null,
      voidedInvoiceDueAt: null,
    };
    expect(
      staffBuyerDefaultSchema.parse({ ...base, voidedInvoiceId: invoiceId }).voidedInvoiceId,
    ).toBe(invoiceId);
    expect(staffBuyerDefaultSchema.parse(base).voidedInvoiceId).toBeNull();
  });
});
