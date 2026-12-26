import { saleUpdatedByStaffPayloadSchemaV1 } from "@auction/types";
import { describe, expect, it } from "vitest";
import { diffStaffEditFields } from "./staff-edit-changes.js";

describe("diffStaffEditFields", () => {
  it("lists only the listed fields that differ, with the value before and after", () => {
    const changes = diffStaffEditFields(
      { reservePrice: "500.00", title: "A", description: "old" },
      { reservePrice: "750.00", title: "A", description: "new" },
      ["reservePrice", "title"],
    );
    expect(changes).toEqual({ reservePrice: { from: "500.00", to: "750.00" } });
  });

  it("keeps money as the string the row holds and dates as ISO strings", () => {
    const changes = diffStaffEditFields(
      { startingPrice: "0.10", startTime: new Date("2026-12-10T10:00:00Z") },
      { startingPrice: "0.30", startTime: new Date("2026-12-11T10:00:00Z") },
      ["startingPrice", "startTime"],
    );
    expect(changes).toEqual({
      startingPrice: { from: "0.10", to: "0.30" },
      startTime: { from: "2026-12-10T10:00:00.000Z", to: "2026-12-11T10:00:00.000Z" },
    });
  });

  it("treats an unset field as null and the same instant as unchanged", () => {
    expect(
      diffStaffEditFields(
        { reservePrice: undefined, startTime: new Date("2026-12-10T10:00:00Z") },
        { reservePrice: null, startTime: new Date("2026-12-10T10:00:00Z") },
        ["reservePrice", "startTime"],
      ),
    ).toBeNull();
    expect(
      diffStaffEditFields({ reservePrice: null }, { reservePrice: "100.00" }, ["reservePrice"]),
    ).toEqual({ reservePrice: { from: null, to: "100.00" } });
  });

  it("summarises a band list too long to record, so the record still fits the schema", () => {
    const bands = (rate: string) =>
      Array.from({ length: 200 }, (_, i) => ({ hammerThresholdMinor: i * 1000, rate }));
    const changes = diffStaffEditFields(
      { buyerPremiumTiers: bands("0.1500") },
      { buyerPremiumTiers: bands("0.1000") },
      ["buyerPremiumTiers"],
    );
    const entry = changes?.buyerPremiumTiers;
    expect(entry?.to).toMatch(/^200 bands, digest [0-9a-f]{12}$/);
    expect(entry?.from).not.toBe(entry?.to);
    expect(saleUpdatedByStaffPayloadSchemaV1.safeParse({ changes }).success).toBe(true);
  });
});
