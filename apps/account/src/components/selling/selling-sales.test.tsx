// @vitest-environment jsdom
import type { SalesPageVm } from "@/server/domain/selling/selling-sales.vm";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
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

describe("SellingSales refunds", () => {
  const first = page.rows[0] as SalesPageVm["rows"][number];
  const refunded: SalesPageVm = {
    ...page,
    rows: [
      {
        ...first,
        feesPence: 0,
        refundedPence: 6_000,
        salePricePence: 40_000,
        netPence: 34_000,
      },
      { ...first, saleId: "sale-2", refundedPence: 0 },
    ],
    summary: { ...page.summary, refundedPence: 6_000 },
  };

  it("shows a Refunded column and stat, with a dash where nothing was refunded", () => {
    const html = renderToStaticMarkup(<SellingSales page={refunded} />);
    expect(html).toContain(">Refunded<");
    expect(html).toContain("£60.00");
    expect(html).toContain("—");
    expect(html).not.toMatch(/refunded[^<]*fees|fees[^<]*refunded/i);
  });

  it("shows no Refunded stat or line when no sale has one", () => {
    const html = renderToStaticMarkup(<SellingSales page={page} />);
    // The table column stays, with a dash; the stat and the card line appear only with a refund.
    expect(html).not.toMatch(/<dt[^>]*>Refunded<\/dt>/);
  });
});
