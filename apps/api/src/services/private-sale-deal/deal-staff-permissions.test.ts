import type { AdminDealTerms } from "@auction/validators";
import { describe, expect, it } from "vitest";
import { TERM_RULES, termsMoveMoney } from "./deal-staff-permissions.js";

describe("termsMoveMoney", () => {
  it.each([
    [{ priceMinor: 100 }],
    [{ priceMinor: null }],
    [{ buyerFeeBps: 0 }],
    [{ sellerCommissionBps: null }],
    [{ costsMinor: 0 }],
    [{ vatTreatment: "margin_scheme" }],
    [{ partiesDisclosed: true, vatTreatment: "margin_scheme" }],
  ] as [AdminDealTerms][])("is true when %j changes a money term", (terms) => {
    expect(termsMoveMoney(terms)).toBe(true);
  });

  it.each([
    [{ partiesDisclosed: true }],
    [{ offerExpiresAt: null }],
    [{ priceMinor: undefined }],
  ] as [AdminDealTerms][])("is false for %j", (terms) => {
    expect(termsMoveMoney(terms)).toBe(false);
  });

  it("covers every term finance owns", () => {
    const financeTerms = (Object.keys(TERM_RULES) as (keyof AdminDealTerms)[]).filter(
      (key) => TERM_RULES[key].ability === "finance",
    );
    expect(financeTerms.length).toBeGreaterThan(0);
    for (const key of financeTerms) {
      expect(termsMoveMoney({ [key]: null } as AdminDealTerms), key).toBe(true);
    }
  });
});
