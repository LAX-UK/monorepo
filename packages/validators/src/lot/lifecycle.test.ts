import { describe, expect, it } from "vitest";
import { updateLotStatusBodySchema } from "../sale/lifecycle.js";
import { bulkLotsBodySchema, cancelLotBodySchema, withdrawalReasonSchema } from "./lifecycle.js";

const ids = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"];

describe("withdrawing a lot needs a written reason", () => {
  it("trims the reason and rejects an empty or blank one", () => {
    expect(withdrawalReasonSchema.parse("  Seller asked  ")).toBe("Seller asked");
    expect(withdrawalReasonSchema.safeParse("").success).toBe(false);
    expect(withdrawalReasonSchema.safeParse("   ").success).toBe(false);
  });

  it("keeps the 500 character limit", () => {
    expect(withdrawalReasonSchema.safeParse("a".repeat(500)).success).toBe(true);
    expect(withdrawalReasonSchema.safeParse("a".repeat(501)).success).toBe(false);
  });

  it("is required by the single-lot cancel body", () => {
    expect(cancelLotBodySchema.safeParse({}).success).toBe(false);
    expect(cancelLotBodySchema.safeParse({ reason: "Withdrawn by seller" }).success).toBe(true);
  });

  it("is required when a bulk request withdraws lots, not when it publishes them", () => {
    expect(bulkLotsBodySchema.safeParse({ ids, op: "cancel" }).success).toBe(false);
    expect(bulkLotsBodySchema.safeParse({ ids, op: "cancel", reason: "  " }).success).toBe(false);
    expect(bulkLotsBodySchema.safeParse({ ids, op: "cancel", reason: "Pulled" }).success).toBe(
      true,
    );
    expect(bulkLotsBodySchema.safeParse({ ids, op: "publish" }).success).toBe(true);
  });

  it("is required when a status change sets a lot to cancelled, and only then", () => {
    expect(updateLotStatusBodySchema.safeParse({ status: "cancelled" }).success).toBe(false);
    expect(
      updateLotStatusBodySchema.safeParse({ status: "cancelled", reason: "Pulled" }).success,
    ).toBe(true);
    expect(updateLotStatusBodySchema.safeParse({ status: "ended" }).success).toBe(true);
  });
});
