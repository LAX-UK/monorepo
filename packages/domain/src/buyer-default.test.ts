import { describe, expect, it } from "vitest";
import {
  type BuyerDefaultFacts,
  buyerDefaultBlock,
  buyerDefaultCancelsHeldPayment,
  pickUnderbidder,
} from "./buyer-default.js";

const owed: BuyerDefaultFacts = {
  lotStatus: "ended",
  winnerId: "buyer-1",
  payment: { status: "pending", moneyReceived: false },
  fulfilmentStatus: "awaiting_payment",
  hasOpenDispute: false,
};

describe("buyerDefaultBlock", () => {
  it("allows a won lot whose invoice is unpaid", () => {
    expect(buyerDefaultBlock(owed, "returned_to_inventory")).toBeNull();
  });

  it("allows a lot with an abandoned checkout or no invoice yet", () => {
    expect(
      buyerDefaultBlock(
        { ...owed, payment: { status: "cancelled", moneyReceived: false } },
        "returned_to_inventory",
      ),
    ).toBeNull();
    expect(
      buyerDefaultBlock(
        { ...owed, payment: null, fulfilmentStatus: null },
        "returned_to_inventory",
      ),
    ).toBeNull();
  });

  it("refuses a lot that has not ended or has no winner", () => {
    expect(buyerDefaultBlock({ ...owed, lotStatus: "active" }, "returned_to_inventory")?.code).toBe(
      "not_ended",
    );
    expect(buyerDefaultBlock({ ...owed, winnerId: null }, "returned_to_inventory")?.code).toBe(
      "no_winner",
    );
  });

  it.each(["authorized", "captured", "refunded"] as const)(
    "refuses a lot whose payment is %s",
    (status) => {
      expect(
        buyerDefaultBlock(
          { ...owed, payment: { status, moneyReceived: true } },
          "returned_to_inventory",
        )?.code,
      ).toBe("payment_in_progress");
    },
  );

  it("allows a default on a payment held for checks when no money has been received", () => {
    expect(
      buyerDefaultBlock(
        { ...owed, payment: { status: "requires_manual_review", moneyReceived: false } },
        "returned_to_inventory",
      ),
    ).toBeNull();
  });

  it("refuses while LAX holds money it has received (a charge or a bank transfer)", () => {
    const block = buyerDefaultBlock(
      { ...owed, payment: { status: "requires_manual_review", moneyReceived: true } },
      "returned_to_inventory",
    );
    expect(block).toEqual({
      code: "held_for_checks",
      message:
        "The payment is held for our own checks. Finish the review before marking a default.",
    });
  });

  it("keeps the other refusals on a held, unpaid payment", () => {
    const held = { status: "requires_manual_review", moneyReceived: false } as const;
    expect(
      buyerDefaultBlock({ ...owed, payment: held, hasOpenDispute: true }, "returned_to_inventory")
        ?.code,
    ).toBe("open_dispute");
    expect(buyerDefaultBlock({ ...owed, payment: held }, "offered_to_underbidder")?.code).toBe(
      "no_underbidder",
    );
  });

  it("refuses an open dispute and a delivery already under way", () => {
    expect(
      buyerDefaultBlock({ ...owed, hasOpenDispute: true }, "returned_to_inventory")?.code,
    ).toBe("open_dispute");
    expect(
      buyerDefaultBlock({ ...owed, fulfilmentStatus: "in_transit" }, "returned_to_inventory")?.code,
    ).toBe("delivery_started");
  });

  it("refuses a lot already defaulted", () => {
    expect(
      buyerDefaultBlock({ ...owed, fulfilmentStatus: "cancelled" }, "returned_to_inventory")?.code,
    ).toBe("already_cancelled");
  });

  it("needs an underbidder to offer the lot on", () => {
    expect(buyerDefaultBlock(owed, "offered_to_underbidder")?.code).toBe("no_underbidder");
    expect(
      buyerDefaultBlock(
        { ...owed, underbidder: { userId: "u2", legalEntityId: "e2", amount: "900.00" } },
        "offered_to_underbidder",
      ),
    ).toBeNull();
  });
});

describe("pickUnderbidder", () => {
  const bids = [
    { userId: "buyer-1", legalEntityId: "e1", amount: "1000.00" },
    { userId: "u2", legalEntityId: "e2", amount: "900.00" },
    { userId: "u3", legalEntityId: "e3", amount: "950.00" },
    { userId: "buyer-1", legalEntityId: "e1", amount: "800.00" },
  ];

  it("is the highest bid from anyone other than the winner", () => {
    expect(pickUnderbidder(bids, "e1")).toEqual({
      userId: "u3",
      legalEntityId: "e3",
      amount: "950.00",
    });
  });

  it("is null when only the winner bid", () => {
    expect(pickUnderbidder([bids[0] as (typeof bids)[number]], "e1")).toBeNull();
    expect(pickUnderbidder([], "e1")).toBeNull();
  });

  it("compares amounts as numbers", () => {
    expect(
      pickUnderbidder(
        [
          { userId: "u2", legalEntityId: "e2", amount: "95.00" },
          { userId: "u3", legalEntityId: "e3", amount: "1000.00" },
        ],
        "e1",
      )?.userId,
    ).toBe("u3");
  });

  it("leaves out the buyer's person under any account when the buyer's user is given", () => {
    const other = [
      { userId: "buyer-1", legalEntityId: "e-company", amount: "990.00" },
      { userId: "u2", legalEntityId: "e2", amount: "900.00" },
    ];
    expect(pickUnderbidder(other, "e1")?.userId).toBe("buyer-1");
    expect(pickUnderbidder(other, "e1", "buyer-1")?.userId).toBe("u2");
  });

  it("skips suspended, closed and deletion-pending accounts", () => {
    const states = ["suspended", "closed", "deletion_pending"] as const;
    for (const accountState of states) {
      expect(
        pickUnderbidder(
          [
            { userId: "u2", legalEntityId: "e2", amount: "950.00", accountState },
            { userId: "u3", legalEntityId: "e3", amount: "900.00" },
          ],
          "e1",
        )?.userId,
      ).toBe("u3");
    }
    expect(
      pickUnderbidder(
        [{ userId: "u2", legalEntityId: "e2", amount: "9.00", accountState: "closed" }],
        "e1",
      ),
    ).toBeNull();
  });
});

describe("buyerDefaultCancelsHeldPayment", () => {
  it("is true only for a held payment with no money received", () => {
    expect(
      buyerDefaultCancelsHeldPayment({ status: "requires_manual_review", moneyReceived: false }),
    ).toBe(true);
    expect(
      buyerDefaultCancelsHeldPayment({ status: "requires_manual_review", moneyReceived: true }),
    ).toBe(false);
    expect(buyerDefaultCancelsHeldPayment({ status: "pending", moneyReceived: false })).toBe(false);
    expect(buyerDefaultCancelsHeldPayment(null)).toBe(false);
  });
});
