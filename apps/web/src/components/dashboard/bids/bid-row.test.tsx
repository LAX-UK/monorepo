// The device is in London: a visitor elsewhere has chosen their zone.
process.env.TZ = "Europe/London";

import type { MyBidCardVm } from "@/lib/bid/my-bids.vm";
import { renderAsVisitorIn, setViewerZone } from "@/test/viewer-zone";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { BidRow } from "./bid-row";

const CLOSES = { iso: "2026-11-12T18:00:00.000Z", zone: "Europe/London" };

function card(over: Partial<MyBidCardVm> = {}): MyBidCardVm {
  return {
    id: "b1",
    lotId: "l1",
    href: "/lots/l1",
    image: null,
    title: "Harbour Light",
    lotLabel: "Lot 14",
    saleId: "s1",
    saleTitle: "Winter Evening Sale",
    placedBy: null,
    placementNote: null,
    status: "winning",
    statusLabel: "Winning",
    figures: [{ label: "closes", value: "Thu 12 Nov" }],
    closes: CLOSES,
    next: null,
    more: [],
    closesAt: 0,
    amount: 0,
    ...over,
  };
}

const row = (c: MyBidCardVm) => <BidRow card={c} onOpenHistory={vi.fn()} bidBlockedReason={null} />;

afterEach(() => setViewerZone(null));

describe("BidRow for a maximum waiting for the sale", () => {
  it("shows the maximum and the opening time on a narrow row, not the empty current bid", () => {
    renderAsVisitorIn(
      "Europe/London",
      row(
        card({
          status: "maximum-set",
          statusLabel: "Maximum set",
          closes: null,
          figures: [
            { label: "current bid", value: "–", hiddenNarrow: true },
            { label: "your maximum", value: "£56,000.00" },
            { label: "opens", value: "2 Dec 10:00" },
          ],
        }),
      ),
    );
    const cells = [...(document.querySelector("[data-record-figures]")?.children ?? [])];
    expect(cells[0]?.className).toContain("hidden @2xl:flex");
    expect(cells[1]?.className).not.toContain("hidden");
    expect(cells[2]?.className).not.toContain("hidden");
    expect(cells[1]).toHaveTextContent("£56,000.00");
    expect(cells[2]).toHaveTextContent("2 Dec 10:00");
  });
});

describe("BidRow's own-time text", () => {
  it("adds the close in the visitor's time as plain text, not a button", () => {
    renderAsVisitorIn("Africa/Cairo", row(card()));
    // Once under the close (wide row) and once after the facts (narrow row); CSS shows one.
    expect(screen.getAllByText("20:00")).toHaveLength(2);
    const closes = screen.getByText("Thu 12 Nov").closest("div");
    expect(closes).toHaveTextContent("20:00 in Cairo");
    expect(screen.queryByRole("button", { name: /show details/i })).toBeNull();
  });

  it("names the day when the visitor's day differs", () => {
    renderAsVisitorIn("Australia/Sydney", row(card()));
    expect(screen.getAllByText("Fri 13 Nov")).toHaveLength(2);
  });

  it.each(["Europe/London", "UTC", null])("adds nothing for %s", (zone) => {
    const { container } = renderAsVisitorIn(zone, row(card()));
    expect(container.querySelector("time")).toBeNull();
  });

  it("adds nothing to a row with no close to quote", () => {
    const { container } = renderAsVisitorIn("Africa/Cairo", row(card({ closes: null })));
    expect(container.querySelector("time")).toBeNull();
  });
});

describe("BidRow's paddle for the sale", () => {
  it("names the paddle beside the sale when the list is of one sale", () => {
    renderAsVisitorIn(
      "Europe/London",
      <BidRow card={card()} onOpenHistory={vi.fn()} bidBlockedReason={null} paddle={147} />,
    );
    expect(screen.getByText("Paddle 147")).toBeInTheDocument();
    expect(screen.getByText("Winter Evening Sale")).toBeInTheDocument();
  });

  it("says nothing about a paddle when there is none to show", () => {
    renderAsVisitorIn("Europe/London", row(card()));
    expect(screen.queryByText(/paddle/i)).not.toBeInTheDocument();
  });
});
