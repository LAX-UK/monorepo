// @vitest-environment jsdom
import type { SalesPageVm } from "@/server/domain/selling/selling-sales.vm";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SellingSales } from "./selling-sales";

afterEach(cleanup);

const page: SalesPageVm = {
  period: "last-12-months",
  periodRange: null,
  rows: [
    {
      saleId: "sale-1",
      title: "Untitled",
      edition: "Edition 1",
      soldOn: "Fri 18 Sep 2026",
      soldAtIso: "2026-09-18T10:00:00.000Z",
      channel: "lax",
      salePricePence: 10_000,
      feesPence: 1_000,
      refundedPence: 0,
      netPence: 9_000,
      payout: { label: "Paid", tone: "success", stage: "paid" },
    },
  ],
  summary: {
    count: 1,
    salePricePence: 10_000,
    feesPence: 1_000,
    refundedPence: 0,
    netPence: 9_000,
    paidOutPence: 9_000,
    toComePence: 0,
  },
  noneInPeriod: false,
  totalCount: 1,
};

describe("SellingSales Download CSV", () => {
  it("navigates to the statement, so a failed export can land on its page (CSW-57)", () => {
    render(<SellingSales page={page} />);
    const link = screen.getByRole("link", { name: "Download CSV" });
    expect(link.getAttribute("href")).toContain("/statement.csv");
    // A `download` link would save the redirect's HTML page as a file and show nothing.
    expect(link.hasAttribute("download")).toBe(false);
  });
});
