import type { SaleStatus } from "@auction/types";
import { describe, expect, it } from "vitest";
import { countableLotCount, publicSaleStatus, tallySaleLots } from "./sale-public-state.js";

const now = new Date("2026-11-10T12:00:00Z");
const past = new Date("2026-11-01T12:00:00Z");
const future = new Date("2026-12-01T12:00:00Z");
const lots = (...statuses: string[]) => tallySaleLots(statuses.map((status) => ({ status })));
const shown = (status: SaleStatus, endTime: Date, ...statuses: string[]) =>
  publicSaleStatus({ status, endTime }, lots(...statuses), now);

describe("tallySaleLots", () => {
  it("counts stored (cancelled) and projected (withdrawn) lots as withdrawn", () => {
    expect(lots("ended", "cancelled", "withdrawn", "voided")).toEqual({ total: 4, withdrawn: 2 });
  });
});

describe("countableLotCount", () => {
  it.each([
    [1, 0, 1],
    [11, 1, 10],
    [11, 11, 0],
    [0, 3, 0],
  ])("of %i catalogue lots with %i withdrawn counts %i", (catalogue, withdrawn, expected) => {
    expect(countableLotCount(catalogue, withdrawn)).toBe(expected);
  });
});

describe("publicSaleStatus", () => {
  it("shows an ended sale with every lot withdrawn as cancelled", () => {
    expect(shown("ended", past, "cancelled", "cancelled")).toBe("cancelled");
    expect(shown("ended", past, "cancelled")).toBe("cancelled");
  });

  it.each(["scheduled", "active"] as const)("does so for a %s sale past its end", (status) => {
    expect(shown(status, past, "cancelled")).toBe("cancelled");
  });

  it("leaves a sale that is still to close as it is", () => {
    expect(shown("scheduled", future, "cancelled")).toBe("scheduled");
    expect(shown("active", future, "cancelled")).toBe("active");
  });

  it("leaves a sale with any lot that was not withdrawn as it is", () => {
    expect(shown("ended", past, "cancelled", "ended")).toBe("ended");
    expect(shown("ended", past, "cancelled", "voided")).toBe("ended");
  });

  it("leaves a sale with no lots, and a draft, as they are", () => {
    expect(shown("ended", past)).toBe("ended");
    expect(shown("draft", past, "cancelled")).toBe("draft");
  });
});
