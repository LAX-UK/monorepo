import { lotPriceDisplay } from "@/lib/lot-price-display";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const base: Pick<
  Lot,
  | "status"
  | "winnerId"
  | "currentPrice"
  | "auctionType"
  | "buyNowPrice"
  | "startingPrice"
  | "marketingDetails"
> = {
  status: "ended",
  winnerId: null,
  currentPrice: "5000.00",
  auctionType: "english",
  buyNowPrice: null,
  startingPrice: "1000.00",
  marketingDetails: { estimate: { low: "1000.00", high: "2000.00", currency: "GBP" } },
};

describe("lotPriceDisplay", () => {
  it("shows Sold for when hasWinner is true without buyer id", () => {
    expect(lotPriceDisplay({ ...base, hasWinner: true })).toEqual({
      label: "Sold for",
      value: "£5,000.00",
    });
  });

  it("shows Unsold when hasWinner is false", () => {
    expect(lotPriceDisplay({ ...base, hasWinner: false })).toEqual({
      label: "Unsold",
      value: "—",
    });
  });

  it("shows Ended, with no price, while the result is open", () => {
    expect(lotPriceDisplay({ ...base, hasWinner: false, resultPending: true })).toEqual({
      label: "Ended",
      value: "—",
    });
  });

  it("never shows a LAX price for a lot run on ATG", () => {
    const open = lotPriceDisplay({ ...base, status: "active", atgSaleState: "live" });
    expect(open).toEqual({ label: "Bidding", value: "On ATG", outbound: true });
    const sold = lotPriceDisplay({
      ...base,
      atgSaleState: "ended",
      atgSold: true,
      atgHammerPrice: "9200.00",
    });
    expect(sold).toEqual({ label: "Sold", value: "£9,200 hammer" });
    expect(lotPriceDisplay({ ...base, atgSaleState: "ended", atgSold: false })).toEqual({
      label: "Result",
      value: "Not sold",
    });
  });
});
