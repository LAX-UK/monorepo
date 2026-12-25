import { describe, expect, it } from "vitest";
import { accountingHref } from "./accounting-queue.vm";

describe("Accounting URL state", () => {
  it("builds links that keep the search and restart paging, and drop the retired company filter", () => {
    expect(accountingHref({ reference: "LAX-BID-INV-1", offset: "50" }, { tab: "failed" })).toBe(
      "/admin/finance/accounting?reference=LAX-BID-INV-1&tab=failed",
    );
    expect(accountingHref({ organisation: "london_art_exchange" }, { tab: "failed" })).toBe(
      "/admin/finance/accounting?tab=failed",
    );
    expect(accountingHref({ tab: "failed" }, { offset: 50 })).toBe(
      "/admin/finance/accounting?tab=failed&offset=50",
    );
  });
});
