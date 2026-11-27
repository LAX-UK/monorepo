import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AtgExternalBiddingPanel } from "./atg-external-bidding";

const startTime = new Date("2026-11-29T18:00:00Z");
const endTime = new Date("2026-12-13T19:00:00Z");
const beforeOpen = new Date("2026-11-27T12:00:00Z");
const duringSale = new Date("2026-12-01T12:00:00Z");

const liveSale = {
  status: "draft",
  sellingPlatform: "atg",
  atgDistribution: "public_marketplace",
  atgAuctionState: "live",
  startTime,
  endTime,
} as const;
const endedSale = { ...liveSale, atgAuctionState: "ended" } as const;

describe("AtgExternalBiddingPanel", () => {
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
    expect(
      screen.getByText(
        "This sale runs on LAX Auctions, our online saleroom. Sign in with your LAX account and register to bid before it opens.",
      ),
    ).toBeInTheDocument();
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
    expect(
      screen.getByText(
        "Bids, closing times and results are on LAX Auctions. Sign in with your LAX account. No new account needed.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toBeInTheDocument();
  });

  it("ended: shows closed copy and a results link", () => {
    render(<AtgExternalBiddingPanel sale={endedSale} now={duringSale} />);
    expect(screen.getByText("Ended on LAX Auctions")).toBeInTheDocument();
    expect(
      screen.getByText("Bidding on this sale has closed on LAX Auctions."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See results on LAX Auctions/ })).toBeInTheDocument();
  });

  it.each([
    [
      "before",
      beforeOpen,
      liveSale,
      "Register on LAX Auctions",
      /Bidding opens Sun 29 Nov, 18:00 GMT on LAX Auctions\./,
    ],
    [
      "live",
      duringSale,
      liveSale,
      "Bid on LAX Auctions",
      /Closes from Sun 13 Dec, 19:00 GMT\. The current bid and exact closing time are on LAX Auctions\./,
    ],
  ] as const)("lot panel, %s", (_phase, now, sale, button, text) => {
    render(<AtgExternalBiddingPanel sale={sale} lot={{ sold: undefined }} now={now} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: new RegExp(button) })).toBeInTheDocument();
  });

  it.each([
    [true, "This lot sold on LAX Auctions."],
    [false, "This lot did not sell on LAX Auctions."],
    [undefined, "Bidding on this lot has closed."],
  ])("lot panel, ended (sold=%s)", (sold, copy) => {
    render(<AtgExternalBiddingPanel sale={endedSale} lot={{ sold }} now={duringSale} />);
    expect(screen.getByText(copy)).toBeInTheDocument();
  });

  it.each([
    ["before", liveSale, beforeOpen, undefined],
    ["live", liveSale, duringSale, undefined],
    ["ended", endedSale, duringSale, undefined],
    ["lot ended", endedSale, duringSale, { sold: true }],
  ] as const)("never says ATG to visitors (%s)", (_n, sale, now, lot) => {
    const { container } = render(
      <AtgExternalBiddingPanel sale={sale} now={now} {...(lot ? { lot } : {})} />,
    );
    expect(container.textContent).not.toMatch(/\bATG\b/);
    expect(container.innerHTML).not.toMatch(/aria-label="[^"]*ATG/);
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
