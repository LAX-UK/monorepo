import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import { parseSale } from "@/lib/data/http/parse";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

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

const lot = (result: AtgPanelLot["result"], over: Partial<AtgPanelLot> = {}): AtgPanelLot => ({
  id: "l1",
  startingPrice: "4500.00",
  estimateLine: "£4,500–£6,500",
  result,
  ...over,
});
const open = { kind: "open" } as const;
const closed = { kind: "closed" } as const;
const sold = { kind: "sold", hammerPrice: "9200.00" } as const;
const notSold = { kind: "not_sold" } as const;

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
    expect(screen.getByText("On ATG")).toBeInTheDocument();
    expect(screen.getByText("Bidding opens Sun 29 Nov, 18:00 GMT")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Register on ATG/ });
    expect(link).toHaveAttribute("href", "https://auctions.lax.bid/");
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("rel");
    expect(link).not.toHaveTextContent("new tab");
  });

  it("live: names the first close and sends bidders to ATG", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByText("Live on ATG")).toBeInTheDocument();
    expect(
      screen.getByText("Lots close one by one from Sun 13 Dec, 19:00 GMT"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toBeInTheDocument();
  });

  it("closing: from the sale's end time while ATG still has lots open", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={afterEnd} />);
    expect(screen.getByText("Closing now")).toBeInTheDocument();
    expect(screen.getByText("Lots are closing one by one")).toBeInTheDocument();
    expect(
      screen.getByText(
        "A late bid can extend a lot by a few minutes. Follow the closing live on ATG.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Watch the closing on ATG/ })).toBeInTheDocument();
  });

  it("finished: bidding has closed and results are to follow, before staff close it", () => {
    render(<AtgExternalBiddingPanel sale={finishedSale} now={afterEnd} />);
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("Results to follow")).toBeInTheDocument();
    expect(
      screen.getByText("Results appear here shortly. You can see them now on ATG."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See results on ATG/ })).toBeInTheDocument();
  });

  it("ended: says the sale ended and how many lots sold, never 'to follow'", () => {
    const { container } = render(<AtgExternalBiddingPanel sale={endedSale} now={afterEnd} />);
    expect(screen.getByText("Sale ended")).toBeInTheDocument();
    expect(screen.getByText("Sun 13 Dec")).toBeInTheDocument();
    expect(screen.getByText("112 of 151 lots sold")).toBeInTheDocument();
    expect(screen.getByText("Hammer prices are shown on each lot.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/to follow/i);
    expect(screen.getByRole("link", { name: /See results on ATG/ })).toBeInTheDocument();
  });

  it("ended: leaves the count out rather than guess when the API sent none", () => {
    const { atgLotCount: _l, atgSoldLotCount: _s, ...bare } = endedSale;
    render(<AtgExternalBiddingPanel sale={bare} now={afterEnd} />);
    expect(screen.getByText("Sale ended")).toBeInTheDocument();
    expect(screen.queryByText(/lots sold/)).not.toBeInTheDocument();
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

describe("AtgExternalBiddingPanel, where it goes", () => {
  it("says where the main button goes, with the arrow hidden from assistive technology", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(
      screen.getByText(
        "You'll go to auctions.lax.bid, our ATG bidding site. Sign in with your lax account; no new account needed.",
      ),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Bid on ATG" });
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("before opening: the address line makes no promise about approval", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={beforeOpen} />);
    expect(
      screen.getByText(
        "You'll go to auctions.lax.bid, our ATG bidding site. No new account needed.",
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/approv/i);
  });

  it("offers How bidding on ATG works while bidding is still to come or under way", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByRole("button", { name: "How bidding on ATG works" })).toBeInTheDocument();
  });

  it("opens the ATG help text from How bidding on ATG works", async () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    fireEvent.click(screen.getByRole("button", { name: "How bidding on ATG works" }));
    expect(await screen.findByText(/Auction Technology Group/)).toBeInTheDocument();
    expect(screen.getByText("Online auction on ATG")).toBeInTheDocument();
  });

  it("has no address line, and no explainer, once only the result is left", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} now={afterEnd} />);
    expect(screen.queryByText(/You'll go to/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /How bidding/ })).not.toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel, lot", () => {
  it.each([
    [
      "before opening",
      beforeOpen,
      liveSale,
      /Bidding opens Sun 29 Nov, 18:00 GMT on ATG, our partner auction platform\./,
      "Register on ATG",
    ],
    [
      "live",
      duringSale,
      liveSale,
      /Lots close from Sun 13 Dec, 19:00 GMT\. The current bid and exact closing time are on ATG, our partner auction platform\./,
      "Bid on ATG",
    ],
    ["closing", afterEnd, liveSale, /This lot is closing now\./, "Watch the closing on ATG"],
  ] as const)(
    "open lot, %s: shows the catalogue starting bid and estimate, never a bid",
    (_n, now, sale, text, button) => {
      render(<AtgExternalBiddingPanel sale={sale} lot={lot(open)} now={now} />);
      expect(screen.getByText("Starting bid")).toBeInTheDocument();
      expect(screen.getByText("£4,500")).toBeInTheDocument();
      expect(screen.getByText("Estimate £4,500–£6,500")).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: new RegExp(button) })).toBeInTheDocument();
      expect(screen.queryByText(/current bid £/i)).not.toBeInTheDocument();
    },
  );

  it("closed lot in a running sale: the estimate leads, the starting bid is a small line", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} lot={lot(closed)} now={afterEnd} />);
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("The result will appear here shortly.")).toBeInTheDocument();
    const lead = screen.getByText("£4,500–£6,500");
    expect(lead.className).toMatch(/text-lax-28/);
    const small = screen.getByText("Starting bid £4,500");
    expect(small.className).toMatch(/text-lax-13/);
    expect(screen.getByRole("link", { name: /See the result on ATG/ })).toBeInTheDocument();
  });

  it("closed lot in an ended sale: no result to promise, the link to see it on ATG", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} lot={lot(closed)} now={afterEnd} />);
    expect(screen.getByText("Bidding has closed")).toBeInTheDocument();
    expect(screen.getByText("The result is on ATG.")).toBeInTheDocument();
    expect(screen.queryByText(/will appear here shortly/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the result on ATG/ })).toBeInTheDocument();
  });

  it("closed lot while the sale is closing or finished: the result is on its way", () => {
    for (const [sale, now] of [
      [liveSale, afterEnd],
      [finishedSale, afterEnd],
    ] as const) {
      const { unmount } = render(
        <AtgExternalBiddingPanel sale={sale} lot={lot(closed)} now={now} />,
      );
      expect(screen.getByText("The result will appear here shortly.")).toBeInTheDocument();
      unmount();
    }
  });

  it("sold lot: the hammer leads, then the estimate and the starting bid, and no button", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} lot={lot(sold)} now={afterEnd} />);
    expect(screen.getByText("Hammer price")).toBeInTheDocument();
    expect(screen.getByText("£9,200").className).toMatch(/text-lax-28/);
    expect(screen.getByText("Estimate £4,500–£6,500").className).toMatch(/text-lax-13/);
    expect(screen.getByText("Starting bid £4,500").className).toMatch(/text-lax-13/);
    expect(
      screen.getByText(
        "Sold on ATG on Sun 13 Dec. Buyer's premium and charges were added to this price.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("not sold lot: the estimate leads, the starting bid is small", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} lot={lot(notSold)} now={afterEnd} />);
    expect(screen.getByText("Estimate")).toBeInTheDocument();
    expect(screen.getByText("£4,500–£6,500").className).toMatch(/text-lax-28/);
    expect(screen.getByText("Starting bid £4,500").className).toMatch(/text-lax-13/);
  });

  it("a closed lot with no estimate is led by its starting bid", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot(notSold, { estimateLine: null })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("£4,500").className).toMatch(/text-lax-28/);
  });

  it("names the lot's own close day when it has one, else the sale's", () => {
    const lotEnd = new Date("2026-12-14T19:00:00Z");
    const { rerender } = render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot(sold, { endTime: lotEnd })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText(/Sold on ATG on Mon 14 Dec\./)).toBeInTheDocument();
    rerender(<AtgExternalBiddingPanel sale={endedSale} lot={lot(sold)} now={afterEnd} />);
    expect(screen.getByText(/Sold on ATG on Sun 13 Dec\./)).toBeInTheDocument();
  });

  it("sold lot with no hammer reported: says sold, shows no hammer", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot({ kind: "sold", hammerPrice: null })}
        now={afterEnd}
      />,
    );
    expect(screen.getByText("This lot sold on ATG.")).toBeInTheDocument();
    expect(screen.queryByText("Hammer price")).not.toBeInTheDocument();
  });

  it.each([
    ["before", liveSale, beforeOpen, undefined],
    ["live", liveSale, duringSale, undefined],
    ["closing", liveSale, afterEnd, undefined],
    ["finished", finishedSale, afterEnd, undefined],
    ["ended", endedSale, afterEnd, undefined],
    ["lot sold", endedSale, afterEnd, lot(sold)],
    ["lot closed", liveSale, afterEnd, lot(closed)],
  ] as const)("never uses the retired LAX Auctions name (%s)", (_n, sale, now, atgLot) => {
    const { container } = render(
      <AtgExternalBiddingPanel sale={sale} now={now} {...(atgLot ? { lot: atgLot } : {})} />,
    );
    expect(container.textContent).not.toMatch(/LAX Auctions/);
    expect(container.innerHTML).not.toMatch(/aria-label="[^"]*LAX Auctions/);
  });
});

describe("AtgExternalBiddingPanel, sale not loaded", () => {
  it("shows the neutral ATG panel for an open lot, never LAX bidding", () => {
    render(<AtgExternalBiddingPanel lot={lot(open)} now={duringSale} />);
    expect(screen.getByRole("region", { name: "Bidding on ATG" })).toBeInTheDocument();
    expect(screen.getByText("Bidding on ATG")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View this lot on ATG/ })).toHaveAttribute(
      "href",
      "https://auctions.lax.bid/",
    );
    expect(screen.getByText("Starting bid")).toBeInTheDocument();
  });

  it("keeps a closed lot's result", () => {
    render(<AtgExternalBiddingPanel lot={lot(sold)} now={afterEnd} />);
    expect(screen.getByText("Hammer price")).toBeInTheDocument();
    expect(screen.getByText("£9,200")).toBeInTheDocument();
  });

  it("renders nothing without a sale or a lot", () => {
    const { container } = render(<AtgExternalBiddingPanel now={duringSale} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("AtgExternalBiddingPanel link", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("links to the configured White Label URL", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "https://bid.example.com/catalogue");
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute(
      "href",
      "https://bid.example.com/catalogue",
    );
  });

  it("falls back to the default URL when the configured one is invalid", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "not a url");
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute(
      "href",
      "https://auctions.lax.bid/",
    );
  });
});

const SALEROOM = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";
const charged = { atgBuyerPremiumRate: "0.10" } as const;

describe("AtgExternalBiddingPanel charges", () => {
  it("sale panel: says what a winner pays on top of the hammer, with a link to the terms", () => {
    render(<AtgExternalBiddingPanel sale={{ ...liveSale, ...charged }} now={duringSale} />);
    expect(
      screen.getByText(
        /Charges: 10% buyer's premium \+ VAT, and a 3% internet surcharge \+ VAT, on the hammer price\. 15\.6% in total\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See full terms" })).toHaveAttribute(
      "href",
      "/terms#charges",
    );
  });

  it("lot panel: shows the same line for an open lot", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgBuyerPremiumRate: "0.25" }}
        lot={lot(open)}
        now={duringSale}
      />,
    );
    expect(screen.getByText(/25% buyer's premium.*33\.6% in total/)).toBeInTheDocument();
  });

  it("is left out when the API sent no rate, or the sale has ended", () => {
    const { rerender } = render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.queryByText(/Charges:/)).not.toBeInTheDocument();
    rerender(<AtgExternalBiddingPanel sale={{ ...endedSale, ...charged }} now={afterEnd} />);
    expect(screen.queryByText(/Charges:/)).not.toBeInTheDocument();
  });

  it("shows the surcharge alone when the sale charges no premium", () => {
    render(
      <AtgExternalBiddingPanel sale={{ ...liveSale, atgBuyerPremiumRate: "0" }} now={duringSale} />,
    );
    expect(screen.getByText(/a 3% internet surcharge \+ VAT.*3\.6% in total/)).toBeInTheDocument();
  });

  it("is left out of a lot that has its result", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...endedSale, ...charged }}
        lot={lot(sold)}
        now={afterEnd}
      />,
    );
    expect(screen.queryByText(/Charges:/)).not.toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel the-saleroom link", () => {
  it("sale and lot panels: a secondary link under the main button, in the same tab", () => {
    const sale = { ...liveSale, atgSaleroomUrl: SALEROOM };
    const { unmount } = render(<AtgExternalBiddingPanel sale={sale} now={duringSale} />);
    const link = screen.getByRole("link", { name: "Also on the-saleroom" });
    expect(link).toHaveAttribute("href", SALEROOM);
    expect(link).not.toHaveAttribute("target");
    const main = screen.getByRole("link", { name: /Bid on ATG/ });
    expect(main.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    render(<AtgExternalBiddingPanel sale={sale} lot={lot(open)} now={duringSale} />);
    expect(screen.getByRole("link", { name: "Also on the-saleroom" })).toHaveAttribute(
      "href",
      SALEROOM,
    );
  });

  it("shows wherever the main ATG link shows: ended and unsold panels too", () => {
    const sale = { ...endedSale, atgSaleroomUrl: SALEROOM };
    const { rerender } = render(<AtgExternalBiddingPanel sale={sale} now={afterEnd} />);
    expect(screen.getByRole("link", { name: "Also on the-saleroom" })).toBeInTheDocument();
    rerender(<AtgExternalBiddingPanel sale={sale} lot={lot(notSold)} now={afterEnd} />);
    expect(screen.getByRole("link", { name: "Also on the-saleroom" })).toBeInTheDocument();
    rerender(<AtgExternalBiddingPanel sale={sale} lot={lot(sold)} now={afterEnd} />);
    expect(screen.queryByRole("link", { name: /the-saleroom/ })).not.toBeInTheDocument();
  });

  it("is shown only when the address is set", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.queryByRole("link", { name: /the-saleroom/ })).not.toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel unsold lot", () => {
  it("offers a private enquiry with the lot named, and keeps the result as a text link", () => {
    render(
      <AtgExternalBiddingPanel
        sale={endedSale}
        lot={lot(notSold, { title: "Blue Horizon", lotNumber: 12 })}
        now={afterEnd}
      />,
    );
    expect(
      screen.getByText("This lot didn't sell. You can ask us about buying it privately."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Make an enquiry" })).toHaveAttribute(
      "href",
      "/sell/private-sales?path=buy&about=Lot+12%3A+Blue+Horizon",
    );
    const result = screen.getByRole("link", { name: /See the result on ATG/ });
    expect(result).toHaveAttribute("href", "https://auctions.lax.bid/");
    expect(result.className).not.toMatch(/bg-lax-ink|border/);
  });

  it("does the same when the sale did not load", () => {
    render(
      <AtgExternalBiddingPanel lot={lot(notSold, { title: "Blue Horizon" })} now={afterEnd} />,
    );
    expect(screen.getByRole("link", { name: "Make an enquiry" })).toHaveAttribute(
      "href",
      "/sell/private-sales?path=buy&about=Blue+Horizon",
    );
  });

  it("offers no enquiry for a sold lot or an open one", () => {
    const { rerender } = render(
      <AtgExternalBiddingPanel sale={endedSale} lot={lot(sold)} now={afterEnd} />,
    );
    expect(screen.queryByRole("link", { name: "Make an enquiry" })).not.toBeInTheDocument();
    rerender(<AtgExternalBiddingPanel sale={liveSale} lot={lot(open)} now={duringSale} />);
    expect(screen.queryByRole("link", { name: "Make an enquiry" })).not.toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel charges from a parsed sale", () => {
  it("shows no charges for a sale row that sent no premium rate", () => {
    const sale = parseSale({
      id: "s1",
      title: "Sale",
      status: "draft",
      sellingPlatform: "atg",
      atgAuctionState: "live",
      atgDistribution: "public_marketplace",
      startTime: "2026-11-29T18:00:00.000Z",
      endTime: "2026-12-13T19:00:00.000Z",
    });
    expect(sale.atgBuyerPremiumRate).toBeUndefined();
    render(<AtgExternalBiddingPanel sale={sale} now={duringSale} />);
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toBeInTheDocument();
    expect(screen.queryByText(/Charges:/)).not.toBeInTheDocument();
  });
});

describe("AtgExternalBiddingPanel, links", () => {
  const salePage = "https://auctions.lax.bid/auctions/9846/laxc10004";

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sale panel: opens the sale's own page on ATG when staff have set it", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgWhiteLabelUrl: salePage }}
        now={duringSale}
      />,
    );
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute("href", salePage);
  });

  it("lot panel: opens the lot's sale page, not the White Label home", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgWhiteLabelUrl: salePage }}
        lot={lot(open)}
        now={duringSale}
      />,
    );
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute("href", salePage);
  });

  it("ignores a saved address that is not on the White Label host", () => {
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgWhiteLabelUrl: "https://evil.example/auctions/1" }}
        now={duringSale}
      />,
    );
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute(
      "href",
      "https://auctions.lax.bid/",
    );
  });

  it("goes through LAX sign-in to the sale page only when that is switched on", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("OIDC_ISSUER_URL", "https://auth.lax.bid");
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgWhiteLabelUrl: salePage }}
        now={duringSale}
      />,
    );
    const href = screen.getByRole("link", { name: /Bid on ATG/ }).getAttribute("href");
    expect(href).toContain("https://auth.lax.bid/account/authorise/?");
    expect(new URL(href ?? "").searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });
});

describe("AtgExternalBiddingPanel both links", () => {
  it("sends the main button to the sale's ATG page and adds the-saleroom beneath", () => {
    const page = "https://auctions.lax.bid/auctions/9846/laxc10004";
    const saleroom = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";
    render(
      <AtgExternalBiddingPanel
        sale={{ ...liveSale, atgWhiteLabelUrl: page, atgSaleroomUrl: saleroom }}
        now={duringSale}
      />,
    );
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute("href", page);
    expect(screen.getByRole("link", { name: "Also on the-saleroom" })).toHaveAttribute(
      "href",
      saleroom,
    );
  });
});

describe("AtgExternalBiddingPanel, one card", () => {
  const card = (container: HTMLElement) => container.querySelector("section");
  const KIT = ["rounded-lax-card", "border-lax-line", "bg-lax-surface"];

  it("sale and lot panels draw the same kit card", () => {
    const saleView = render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    const saleClass = card(saleView.container)?.className;
    saleView.unmount();
    const lotView = render(
      <AtgExternalBiddingPanel sale={liveSale} lot={lot(open)} now={duringSale} />,
    );
    expect(card(lotView.container)?.className).toBe(saleClass);
    for (const c of KIT) expect(saleClass).toContain(c);
    expect(saleClass).not.toMatch(/rounded-lg|border-border-hairline|bg-surface-container/);
  });

  it("sale panel uses the kit label and title steps", () => {
    render(<AtgExternalBiddingPanel sale={liveSale} now={duringSale} />);
    expect(screen.getByText("Live on ATG").className).toMatch(/text-lax-13/);
    expect(screen.getByText("Live on ATG").className).toMatch(/text-lax-muted/);
  });
});
