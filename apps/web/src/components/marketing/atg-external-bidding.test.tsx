import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AtgExternalBiddingPanel } from "./atg-external-bidding";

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
    expect(screen.getByText("Results are shown on each lot.")).toBeInTheDocument();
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
      render(
        <AtgExternalBiddingPanel
          sale={sale}
          lot={lot({ atgSaleState: "live", atgClosed: false })}
          now={now}
        />,
      );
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
        lot={lot({ atgSaleState: "live", atgClosed: true })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("The result will appear here shortly.")).toBeInTheDocument();
    expect(screen.getByText("Starting bid")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /See the result on LAX Auctions/ }),
    ).toBeInTheDocument();
  });

  it("sold lot of an ended sale: the hammer, labelled, and no button", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({
          atgSaleState: "ended",
          atgClosed: true,
          atgSold: true,
          atgHammerPrice: "9200.00",
        })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("Hammer price £9,200")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sold on LAX Auctions on Sun 13 Dec. Buyer's premium and charges were added to this price.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Starting bid")).toBeInTheDocument();
  });

  it("sold lot with no hammer reported: says sold, shows no price", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ atgSaleState: "ended", atgClosed: true, atgSold: true })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("This lot sold on LAX Auctions.")).toBeInTheDocument();
    expect(screen.queryByText(/Hammer price/)).not.toBeInTheDocument();
  });

  it("not sold lot: no hammer or result price, the catalogue figures stay", () => {
    const { container } = render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ atgSaleState: "ended", atgClosed: true, atgSold: false })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("This lot didn't sell.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Hammer price/);
  });

  it("reads a lot with no tags against the sale: an ended sale says closed, never not sold", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} lot={lot()} now={afterEnd} />);
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.queryByText("This lot didn't sell.")).not.toBeInTheDocument();
  });

  it.each([
    ["before", liveSale, beforeOpen, undefined],
    ["live", liveSale, duringSale, undefined],
    ["closing", liveSale, afterEnd, undefined],
    ["finished", finishedSale, afterEnd, undefined],
    ["ended", endedSale, afterEnd, undefined],
    [
      "lot sold",
      endedSale,
      afterEnd,
      lot({ atgSaleState: "ended", atgSold: true, atgHammerPrice: "1.00" }),
    ],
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
