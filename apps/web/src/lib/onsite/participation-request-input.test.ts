import { describe, expect, it } from "vitest";
import { absenteeBidFormSchema, buildAbsenteeMailto } from "./participation-request-input";

const ctx = { saleTitle: "Evening Sale", lotNumber: 12, lotTitle: "Harbour", lotUrl: "https://x" };
const contact = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  phone: "07700 900123",
  billingAddress: "1 Test Street, London",
};

describe("absenteeBidFormSchema", () => {
  it("asks for the maximum hammer bid when it is empty", () => {
    const result = absenteeBidFormSchema.safeParse({ ...contact, maxHammerBidPence: null });
    expect(result.error?.issues[0]?.message).toBe("Enter your maximum hammer bid");
  });

  it("says when the maximum is not an amount", () => {
    const result = absenteeBidFormSchema.safeParse({ ...contact, maxHammerBidPence: Number.NaN });
    expect(result.error?.issues[0]?.message).toBe(
      "Enter your maximum hammer bid as an amount, like £5,000",
    );
  });
});

describe("buildAbsenteeMailto", () => {
  it("writes the maximum as pounds from whole pence (CSW-12)", () => {
    const href = buildAbsenteeMailto(ctx, { ...contact, maxHammerBidPence: 500_000 }, "s@lax.art");
    expect(decodeURIComponent(href)).toContain("Maximum Hammer Price Bid: £5,000.00 (excluding");
  });
});
