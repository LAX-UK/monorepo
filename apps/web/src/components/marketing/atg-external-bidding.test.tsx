import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AtgExternalBiddingPanel, AtgNeutralLotPanel } from "./atg-external-bidding";

const startTime = new Date("2026-11-29T18:00:00Z");
const endTime = new Date("2026-12-13T19:00:00Z");
const beforeOpen = new Date("2026-11-27T12:00:00Z");
const duringSale = new Date("2026-12-01T12:00:00Z");
const afterEnd = new Date("2026-12-13T19:30:00Z");

const liveSale = {
  status: "draft",
  sellingPlatform: "atg",
  atgDistribution: "public_marketplace",
  atgAuctionState: "live",
  startTime,
  endTime,
} as const;
const finishedSale = { ...liveSale, atgBiddingClosed: true } as const;
const endedSale = {
  ...liveSale,
  atgAuctionState: "ended",
  atgBiddingClosed: true,
  atgLotCount: 151,
  atgSoldLotCount: 112,
} as const;

const lot = (over: Partial<AtgPanelLot> = {}): AtgPanelLot => ({
  id: "l1",
  startingPrice: "4500.00",
  estimateLine: "£4,500–£6,500",
  result: { kind: "open" },
  ...over,
});

describe("AtgExternalBiddingPanel, sale", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders nothing for ordinary draft sales", () => {
    const { container } = render(
      <AtgExternalBiddingPanel sale={{ ...liveSale, sellingPlatform: "free" }} now={duringSale} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("before opening: says when bidding opens and offers registration", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={beforeOpen} />);
    expect(screen.getByText("On LAX Auctions")).toBeInTheDocument();
    expect(screen.getByText("Bidding opens Sun 29 Nov, 18:00 GMT")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Register on LAX Auctions/ });
    expect(link).toHaveAttribute("href", "https://auctions.lax.bid/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("live: names the first close and sends bidders to LAX Auctions", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByText("Live on LAX Auctions")).toBeInTheDocument();
    expect(
      screen.getByText("Lots close one by one from Sun 13 Dec, 19:00 GMT"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toBeInTheDocument();
  });

  it("closing: from the sale's end time while ATG still has lots open", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={afterEnd} />);
    expect(screen.getByText("Closing now")).toBeInTheDocument();
    expect(screen.getByText("Lots are closing one by one")).toBeInTheDocument();
    expect(
      screen.getByText(
        "A late bid can extend a lot by a few minutes. Follow the closing live on LAX Auctions.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Watch the closing on LAX Auctions/ }),
    ).toBeInTheDocument();
  });

  it("finished: bidding has closed and results are to follow, before staff close it", () => {
    render(<AtgExternalBiddingPanel sale={finishedSale} now={afterEnd} />);
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("Results to follow")).toBeInTheDocument();
    expect(
      screen.getByText("Results appear here shortly. You can see them now on LAX Auctions."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See results on LAX Auctions/ })).toBeInTheDocument();
  });

  it("ended: says the sale ended and how many lots sold, never 'to follow'", () => {
    const { container } = render(<AtgExternalBiddingPanel sale={endedSale} now={afterEnd} />);
    expect(screen.getByText("Sale ended")).toBeInTheDocument();
    expect(screen.getByText("Sun 13 Dec")).toBeInTheDocument();
    expect(screen.getByText("112 of 151 lots sold")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/to follow/i);
    expect(screen.getByRole("link", { name: /See results on LAX Auctions/ })).toBeInTheDocument();
  });

  it("ended: leaves the count out rather than guess when the API sent none", () => {
    const { atgLotCount: _l, atgSoldLotCount: _s, ...bare } = endedSale;
    render(<AtgExternalBiddingPanel sale={bare} now={afterEnd} />);
    expect(screen.getByText("Sun 13 Dec")).toBeInTheDocument();
    expect(screen.queryByText(/lots sold/)).not.toBeInTheDocument();
    expect(screen.getByText("Hammer prices are shown on each lot.")).toBeInTheDocument();
  });

  it("says 'lot' for a one-lot sale", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...endedSale, atgLotCount: 1, atgSoldLotCount: 1 }}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("1 of 1 lot sold")).toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel, lot", () => {
  it.each([
    [
      "before opening",
      beforeOpen,
      liveSale,
      /Bidding opens Sun 29 Nov, 18:00 GMT on LAX Auctions\./,
      "Register on LAX Auctions",
    ],
    [
      "live",
      duringSale,
      liveSale,
      /Closes from Sun 13 Dec, 19:00 GMT\. The current bid and exact closing time are on LAX Auctions\./,
      "Bid on LAX Auctions",
    ],
    [
      "closing",
      afterEnd,
      liveSale,
      /This lot is closing now\./,
      "Watch the closing on LAX Auctions",
    ],
  ] as const)(
    "open lot, %s: shows the catalogue starting bid and estimate, never a bid",
    (_n, now, sale, text, button) => {
      render(<AtgExternalBiddingPanel sale={sale} lot={lot()} now={now} />);
      expect(screen.getByText("Starting bid")).toBeInTheDocument();
      expect(screen.getByText("£4,500")).toBeInTheDocument();
      expect(screen.getByText("Estimate £4,500–£6,500")).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: new RegExp(button) })).toBeInTheDocument();
      expect(screen.queryByText(/current bid £/i)).not.toBeInTheDocument();
    },
  );

  it("closed lot in a running sale: closed, result to follow, catalogue figures stay", () => {
    render(
      <AtgExternalBiddingPanel
        sale={liveSale}
        lot={lot({ result: { kind: "closed" } })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("The result will appear here shortly.")).toBeInTheDocument();
    expect(screen.getByText("Starting bid £4,500")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /See the result on LAX Auctions/ }),
    ).toBeInTheDocument();
  });

  it("sold lot of an ended sale: the hammer, labelled, and no button", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: { kind: "sold", hammerPrice: "9200.00" } })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("Hammer price")).toBeInTheDocument();
    expect(screen.getByText("£9,200")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sold on LAX Auctions on Sun 13 Dec. Buyer's premium and charges were added to this price.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Starting bid £4,500")).toBeInTheDocument();
  });

  it("sold lot with no hammer reported: says sold, shows no price", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: { kind: "sold", hammerPrice: null } })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("This lot sold on LAX Auctions.")).toBeInTheDocument();
    expect(screen.queryByText(/Hammer price/)).not.toBeInTheDocument();
  });

  it("a closed lot leads with the estimate; the starting bid is a small line", () => {
    const { container } = render(
      <AtgExternalBiddingPanel
        sale={liveSale}
        lot={lot({ result: { kind: "closed" } })}
        now={afterEnd}
      />,
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("Estimate")).toBeLessThan(text.indexOf("Starting bid"));
    expect(screen.getByText("Starting bid £4,500")).toBeInTheDocument();
  });

  it("not sold lot: no hammer or result price, the catalogue figures stay", () => {
    const { container } = render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: { kind: "not_sold" } })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("This lot didn't sell.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Hammer price/);
  });

  it("a closed lot of a closed auction ends on a final line, not on a result to come", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: { kind: "closed" } })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("Bidding has closed.")).toBeInTheDocument();
    expect(screen.queryByText("The result will appear here shortly.")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /See the result on LAX Auctions/ }),
    ).toBeInTheDocument();
  });

  it("sold on the lot's own close, falling back to the sale's end", () => {
    const sold = { kind: "sold", hammerPrice: "9200.00" } as const;
    const { rerender } = render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: sold, endTime: new Date("2026-12-13T19:42:00Z") })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText(/Sold on LAX Auctions on Sun 13 Dec\./)).toBeInTheDocument();
    rerender(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ result: sold, endTime: new Date("2026-12-14T00:30:00Z") })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText(/Sold on LAX Auctions on Mon 14 Dec\./)).toBeInTheDocument();
  });

  it.each([
    ["before", liveSale, beforeOpen, undefined],
    ["live", liveSale, duringSale, undefined],
    ["closing", liveSale, afterEnd, undefined],
    ["finished", finishedSale, afterEnd, undefined],
    ["ended", endedSale, afterEnd, undefined],
    ["lot sold", endedSale, afterEnd, lot({ result: { kind: "sold", hammerPrice: "1.00" } })],
  ] as const)("never says ATG to visitors (%s)", (_n, sale, now, atgLot) => {
    const { container } = render(
      <AtgExternalBiddingPanel sale={sale} now={now} {...(atgLot ? { lot: atgLot } : {})} />,
    );
    expect(container.textContent).not.toMatch(/\bATG\b/);
    expect(container.innerHTML).not.toMatch(/aria-label="[^"]*ATG/);
  });
});

describe("AtgExternalBiddingPanel link", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("links to the configured White Label URL", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "https://bid.example.com/catalogue");
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toHaveAttribute(
      "href",
      "https://bid.example.com/catalogue",
    );
  });

  it("falls back to the default URL when the configured one is invalid", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "not a url");
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toHaveAttribute(
      "href",
      "https://auctions.lax.bid/",
    );
  });
});

describe("AtgExternalBiddingPanel sale link", () => {
  const SALE_LINK = "https://auctions.lax.bid/auctions/9846/laxc10004";
  const withLink = { ...liveSale, atgWhiteLabelUrl: SALE_LINK };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sale panel opens the sale's own page", () => {
    render(<AtgExternalBiddingPanel sale={withLink} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toHaveAttribute(
      "href",
      SALE_LINK,
    );
  });

  it("lot panel opens the sale's page too, as ATG's data gives no lot address", () => {
    render(<AtgExternalBiddingPanel sale={withLink} lot={lot()} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toHaveAttribute(
      "href",
      SALE_LINK,
    );
  });

  it("goes through sign-in first when the flag is on", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://account.lax.bid");
    render(<AtgExternalBiddingPanel sale={withLink} now={duringSale} />);
    const href = screen.getByRole("link", { name: /Bid on LAX Auctions/ }).getAttribute("href");
    expect(new URL(href ?? "").searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });
});

describe("AtgNeutralLotPanel", () => {
  it("says where the lot is bid on, with no figures and no LAX bidding, when the sale could not be read", () => {
    const { container } = render(<AtgNeutralLotPanel />);
    expect(screen.getByText("Bidding on LAX Auctions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open LAX Auctions/ })).toHaveAttribute(
      "href",
      "https://auctions.lax.bid/",
    );
    expect(container.textContent).not.toMatch(/£|\bATG\b|Place bid|Register/);
  });
});
