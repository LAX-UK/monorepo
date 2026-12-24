import { describe, expect, it } from "vitest";
import { setAutoBidBodySchema } from "./auto-bid.js";
import { MAX_BID_AMOUNT, bidMoneyAmount, coercedBidMoneyAmount } from "./bid-amount.js";
import { placeBidSchema } from "./bid.js";
import {
  adminTelephonePlaceBidBodySchema,
  scheduleAbsenteeBidBodySchema,
} from "./lot/lifecycle.js";
import { createLotBodySchema } from "./lot/shared-fields.js";
import { adminPaddlePlaceBidBodySchema } from "./paddle.js";
import {
  createTelephoneBookingBodySchema,
  telephoneBookingLimitIncreaseBodySchema,
} from "./telephone-booking.js";

const id = "00000000-0000-4000-8000-000000000001";
const over = MAX_BID_AMOUNT + 0.01;

const AMOUNT_BODIES = [
  {
    name: "placeBidSchema amount",
    parse: (amount: unknown) => placeBidSchema.safeParse({ lotId: id, amount }),
  },
  {
    name: "placeBidSchema maxAutoBidAmount",
    parse: (amount: unknown) =>
      placeBidSchema.safeParse({ lotId: id, amount: 10, maxAutoBidAmount: amount }),
  },
  {
    name: "placeBidSchema autoBidStepAmount",
    parse: (amount: unknown) =>
      placeBidSchema.safeParse({ lotId: id, amount: 10, autoBidStepAmount: amount }),
  },
  {
    name: "setAutoBidBodySchema maximum",
    parse: (amount: unknown) =>
      setAutoBidBodySchema.safeParse({ maxAutoBidAmount: amount, autoBidStepAmount: 10 }),
  },
  {
    name: "setAutoBidBodySchema step",
    parse: (amount: unknown) =>
      setAutoBidBodySchema.safeParse({ maxAutoBidAmount: 10, autoBidStepAmount: amount }),
  },
  {
    name: "scheduleAbsenteeBidBodySchema",
    parse: (amount: unknown) =>
      scheduleAbsenteeBidBodySchema.safeParse({ buyerLegalEntityId: id, maxAmount: amount }),
  },
  {
    name: "adminTelephonePlaceBidBodySchema amount",
    parse: (amount: unknown) =>
      adminTelephonePlaceBidBodySchema.safeParse({
        lotId: id,
        buyerUserId: "u1",
        buyerLegalEntityId: id,
        amount,
      }),
  },
  {
    name: "adminTelephonePlaceBidBodySchema maximum",
    parse: (amount: unknown) =>
      adminTelephonePlaceBidBodySchema.safeParse({
        lotId: id,
        buyerUserId: "u1",
        buyerLegalEntityId: id,
        amount: 10,
        maxAutoBidAmount: amount,
      }),
  },
  {
    name: "adminPaddlePlaceBidBodySchema amount",
    parse: (amount: unknown) =>
      adminPaddlePlaceBidBodySchema.safeParse({
        saleId: id,
        lotId: id,
        paddleNumber: 100,
        amount,
      }),
  },
  {
    name: "adminPaddlePlaceBidBodySchema maximum",
    parse: (amount: unknown) =>
      adminPaddlePlaceBidBodySchema.safeParse({
        saleId: id,
        lotId: id,
        paddleNumber: 100,
        amount: 10,
        maxAutoBidAmount: amount,
      }),
  },
  {
    name: "telephoneBookingLimitIncreaseBodySchema",
    parse: (amount: unknown) => telephoneBookingLimitIncreaseBodySchema.safeParse({ amount }),
  },
  {
    name: "createTelephoneBookingBodySchema authorizedMax",
    parse: (amount: unknown) =>
      createTelephoneBookingBodySchema.safeParse({
        buyerLegalEntityId: id,
        authorizedMax: amount,
      }),
  },
];

describe("bid amount bounds", () => {
  it("holds the technical maximum of £1,000,000,000", () => {
    expect(MAX_BID_AMOUNT).toBe(1_000_000_000);
  });

  describe.each(AMOUNT_BODIES)("$name", ({ parse }) => {
    it("accepts exactly the technical maximum and a two-decimal amount", () => {
      expect(parse(MAX_BID_AMOUNT).success).toBe(true);
      expect(parse(250.75).success).toBe(true);
    });

    it("refuses a penny over the technical maximum, and the old £1 trillion limit", () => {
      expect(parse(over).success).toBe(false);
      expect(parse(1e12).success).toBe(false);
      expect(parse(5_600_000_000).success).toBe(false);
    });

    it("refuses more than two decimals, zero and negative amounts", () => {
      expect(parse(10.001).success).toBe(false);
      expect(parse(0).success).toBe(false);
      expect(parse(-5).success).toBe(false);
    });
  });
});

describe("coercedBidMoneyAmount (staff bodies)", () => {
  it("refuses a third decimal, NaN and Infinity", () => {
    expect(coercedBidMoneyAmount.safeParse("1000.005").success).toBe(false);
    expect(coercedBidMoneyAmount.safeParse("NaN").success).toBe(false);
    expect(coercedBidMoneyAmount.safeParse("Infinity").success).toBe(false);
  });

  it("reads a number or a plain decimal string", () => {
    expect(coercedBidMoneyAmount.parse("1000")).toBe(1000);
    expect(coercedBidMoneyAmount.parse("12.5")).toBe(12.5);
    expect(coercedBidMoneyAmount.parse("0.05")).toBe(0.05);
    expect(coercedBidMoneyAmount.parse(250.75)).toBe(250.75);
  });

  it.each([
    true,
    false,
    "0x10",
    "1e3",
    "1E3",
    ["5"],
    [5],
    {},
    { valueOf: () => 5 },
    "",
    "   ",
    " 5",
    "5 ",
    "+5",
    "-5",
    ".5",
    "5.",
    "1,000",
    "1_000",
    "1..2",
    null,
    undefined,
  ])("refuses %j", (input) => {
    expect(coercedBidMoneyAmount.safeParse(input).success).toBe(false);
  });

  it("gives a string with more than two decimals the two-decimals message", () => {
    const result = coercedBidMoneyAmount.safeParse("5.123");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("Amount must have at most 2 decimal places");
    }
  });

  it("still holds the technical maximum on a string", () => {
    expect(coercedBidMoneyAmount.safeParse(String(MAX_BID_AMOUNT)).success).toBe(true);
    expect(coercedBidMoneyAmount.safeParse(String(over)).success).toBe(false);
  });
});

describe("autoBidStepPresets", () => {
  const preset = (autoBidStepPresets: unknown) =>
    createLotBodySchema.shape.autoBidStepPresets.safeParse(autoBidStepPresets).success;

  it("takes only amounts that could be bid", () => {
    expect(preset([5, 10.5, 250])).toBe(true);
    expect(preset(null)).toBe(true);
    expect(preset([10.001])).toBe(false);
    expect(preset([MAX_BID_AMOUNT + 1])).toBe(false);
    expect(preset([0])).toBe(false);
    expect(preset([-5])).toBe(false);
  });

  it("matches the bid amount rule exactly", () => {
    for (const n of [1, 0.01, 99.99, 10.001, MAX_BID_AMOUNT, over]) {
      expect(preset([n])).toBe(bidMoneyAmount.safeParse(n).success);
    }
  });
});

describe("the large bid confirmation field", () => {
  const withToken = (token: unknown) => ({ largeBidConfirmation: token });

  it("is optional on every bid request that takes it", () => {
    expect(placeBidSchema.safeParse({ lotId: id, amount: 10 }).success).toBe(true);
    expect(
      setAutoBidBodySchema.safeParse({ maxAutoBidAmount: 10, autoBidStepAmount: 1 }).success,
    ).toBe(true);
  });

  it("is accepted as a token on every bid request that takes it", () => {
    const token = "signed.token-value";
    expect(placeBidSchema.parse({ lotId: id, amount: 10, ...withToken(token) })).toMatchObject(
      withToken(token),
    );
    expect(
      setAutoBidBodySchema.parse({
        maxAutoBidAmount: 10,
        autoBidStepAmount: 1,
        ...withToken(token),
      }),
    ).toMatchObject(withToken(token));
    expect(
      scheduleAbsenteeBidBodySchema.parse({
        buyerLegalEntityId: id,
        maxAmount: 10,
        ...withToken(token),
      }),
    ).toMatchObject(withToken(token));
    expect(
      adminTelephonePlaceBidBodySchema.parse({
        lotId: id,
        buyerUserId: "u1",
        buyerLegalEntityId: id,
        amount: 10,
        ...withToken(token),
      }),
    ).toMatchObject(withToken(token));
    expect(
      adminPaddlePlaceBidBodySchema.parse({
        saleId: id,
        lotId: id,
        paddleNumber: 100,
        amount: 10,
        ...withToken(token),
      }),
    ).toMatchObject(withToken(token));
  });

  it("refuses an empty, oversized or non-text value", () => {
    for (const bad of ["", "x".repeat(2049), 12, null]) {
      expect(placeBidSchema.safeParse({ lotId: id, amount: 10, ...withToken(bad) }).success).toBe(
        false,
      );
    }
  });
});
