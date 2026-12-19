import { emptyAdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-defaults";
import {
  adminSaleFormValuesSchema,
  normalizeAdminFormTiersToApi,
} from "@/lib/forms/schemas/admin-sale-form";
import { describe, expect, it } from "vitest";

describe("buyer premium band start that is not an amount", () => {
  const withBands = (second: string) => ({
    ...emptyAdminSaleFormValues(),
    title: "Sale",
    buyerPremiumMode: "bands" as const,
    buyerPremiumTiers: [
      { hammerThresholdMajor: "0", rate: "0.15" },
      { hammerThresholdMajor: second, rate: "0.10" },
    ],
  });
  const tierIssues = (second: string) =>
    adminSaleFormValuesSchema
      .safeParse(withBands(second))
      .error?.issues.filter((i) => i.path[0] === "buyerPremiumTiers")
      .map((i) => [i.path.join("."), i.message]) ?? [];

  it("refuses the unreadable marker against the field, instead of reading it as £0", () => {
    expect(tierIssues("?")).toEqual([
      ["buyerPremiumTiers.1.hammerThresholdMajor", "Enter an amount in pounds"],
    ]);
  });

  it("keeps the empty message and accepts a readable amount", () => {
    expect(tierIssues("")).toEqual([["buyerPremiumTiers.1", "Band 2 needs a starting hammer"]]);
    expect(tierIssues("500000.00")).toEqual([]);
  });
});

describe("normalizeAdminFormTiersToApi with an unreadable band start", () => {
  it("refuses it against the field instead of coercing it to £0 (save-as-draft path)", () => {
    const result = normalizeAdminFormTiersToApi([
      { hammerThresholdMajor: "0", rate: "0.15" },
      { hammerThresholdMajor: "?", rate: "0.10" },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.issues.map((i) => [i.path.join("."), i.message])).toEqual([
      ["buyerPremiumTiers.1.hammerThresholdMajor", "Enter an amount in pounds"],
    ]);
  });

  it("still maps readable starts", () => {
    const result = normalizeAdminFormTiersToApi([
      { hammerThresholdMajor: "0", rate: "0.15" },
      { hammerThresholdMajor: "500000.00", rate: "0.10" },
    ]);
    expect(result.ok && result.data?.[1]?.hammerThresholdMinor).toBe(50_000_000);
  });
});
