import type { PayoutsListVm } from "@/server/domain/selling/selling-payouts.vm";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SellingPayoutsList } from "./selling-payouts";

const row = {
  payoutId: "p1",
  title: "Harbour Print · Edition 12",
  netPence: 34_000,
  grossPence: 40_000,
  feesPence: 0,
  refundedPence: 6_000,
  status: { label: "Due Fri 18 Dec 2026", tone: "info" as const, stage: "to_come" as const },
};
const list = (rows: PayoutsListVm["rows"]): PayoutsListVm => ({
  rows,
  totals: { paidPence: 0, toComePence: 34_000 },
});

describe("SellingPayoutsList refunds", () => {
  it("shows what was refunded after the fees, never as a fee", () => {
    const html = renderToStaticMarkup(<SellingPayoutsList list={list([row])} />);
    expect(html).toContain("Sale price £400.00");
    expect(html).toContain("lax fees £0.00");
    expect(html).toContain("refunded £60.00");
  });

  it("leaves the refunded part out when nothing was refunded", () => {
    const html = renderToStaticMarkup(
      <SellingPayoutsList list={list([{ ...row, refundedPence: 0, netPence: 40_000 }])} />,
    );
    expect(html).not.toContain("refunded");
  });

  it("shows the hold wording while a refund is being checked", () => {
    const html = renderToStaticMarkup(
      <SellingPayoutsList
        list={list([
          {
            ...row,
            refundedPence: 0,
            status: {
              label: "On hold: a refund is being checked",
              tone: "warning",
              stage: "to_come",
            },
          },
        ])}
      />,
    );
    expect(html).toContain("On hold: a refund is being checked");
  });
});
