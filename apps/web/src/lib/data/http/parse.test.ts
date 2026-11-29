import { describe, expect, it } from "vitest";
import { coerceToIsoString, parseBid, parseItemSubmission, parseLot, parseSale } from "./parse";

describe("ATG fields", () => {
  const saleRow = {
    id: "s1",
    title: "Sale",
    status: "draft",
    startTime: "2026-06-01T12:00:00.000Z",
    endTime: "2026-06-02T12:00:00.000Z",
  };
  const lotRow = {
    id: "l1",
    title: "Lot",
    status: "draft",
    currentPrice: "10.00",
    startTime: "2026-06-01T12:00:00.000Z",
    endTime: "2026-06-02T12:00:00.000Z",
  };

  it("keeps sellingPlatform and atgAuctionState on sales", () => {
    expect(
      parseSale({ ...saleRow, sellingPlatform: "atg", atgAuctionState: "ended" }),
    ).toMatchObject({ sellingPlatform: "atg", atgAuctionState: "ended" });
  });

  it("keeps atgDistribution on sales", () => {
    expect(parseSale({ ...saleRow, atgDistribution: "private_test" })).toMatchObject({
      atgDistribution: "private_test",
    });
  });

  it("drops unknown values", () => {
    const sale = parseSale({
      ...saleRow,
      sellingPlatform: "ebay",
      atgAuctionState: "open",
      atgDistribution: "everywhere",
    });
    expect(sale).not.toHaveProperty("atgDistribution");
    expect(sale).not.toHaveProperty("sellingPlatform");
    expect(sale).not.toHaveProperty("atgAuctionState");
  });

  it("keeps atgSold and atgSaleState on lots", () => {
    expect(parseLot({ ...lotRow, atgSold: true, atgSaleState: "ended" })).toMatchObject({
      atgSold: true,
      atgSaleState: "ended",
    });
    expect(parseLot(lotRow)).not.toHaveProperty("atgSaleState");
  });

  it("keeps the ATG closed flag and hammer on lots, and drops malformed ones", () => {
    expect(parseLot({ ...lotRow, atgClosed: true, atgHammerPrice: "9200.00" })).toMatchObject({
      atgClosed: true,
      atgHammerPrice: "9200.00",
    });
    const bad = parseLot({ ...lotRow, atgClosed: "yes", atgHammerPrice: "" });
    expect(bad).not.toHaveProperty("atgClosed");
    expect(bad).not.toHaveProperty("atgHammerPrice");
  });

  it("keeps the sale's page on LAX Auctions when there is one", () => {
    const link = "https://auctions.lax.bid/auctions/9846/laxc10004";
    expect(parseSale({ ...saleRow, atgWhiteLabelUrl: link })).toMatchObject({
      atgWhiteLabelUrl: link,
    });
    expect(parseSale({ ...saleRow, atgWhiteLabelUrl: "" })).not.toHaveProperty("atgWhiteLabelUrl");
    expect(parseSale({ ...saleRow, atgWhiteLabelUrl: 5 })).not.toHaveProperty("atgWhiteLabelUrl");
  });

  it("keeps the ATG bidding and lot counts on sales", () => {
    expect(
      parseSale({ ...saleRow, atgBiddingClosed: true, atgLotCount: 151, atgSoldLotCount: 112 }),
    ).toMatchObject({ atgBiddingClosed: true, atgLotCount: 151, atgSoldLotCount: 112 });
    const bad = parseSale({ ...saleRow, atgBiddingClosed: "x", atgLotCount: -1 });
    expect(bad).not.toHaveProperty("atgBiddingClosed");
    expect(bad).not.toHaveProperty("atgLotCount");
  });

  it("keeps a strict premium rate for the charges line, never a default", () => {
    expect(parseSale({ ...saleRow, atgBuyerPremiumRate: "0.10" })).toMatchObject({
      atgBuyerPremiumRate: "0.10",
    });
    for (const bad of ["10%", "", null, 0.1, undefined]) {
      expect(parseSale({ ...saleRow, atgBuyerPremiumRate: bad })).not.toHaveProperty(
        "atgBuyerPremiumRate",
      );
    }
  });

  it("keeps a the-saleroom address on an ATG sale and drops any other", () => {
    const link = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";
    expect(parseSale({ ...saleRow, atgSaleroomUrl: link })).toMatchObject({
      atgSaleroomUrl: link,
    });
    for (const other of ["https://evil.example/x", "javascript:alert(1)", "", null, 7]) {
      expect(parseSale({ ...saleRow, atgSaleroomUrl: other })).not.toHaveProperty("atgSaleroomUrl");
    }
  });
});

describe("coerceToIsoString", () => {
  it("returns ISO strings for valid dates", () => {
    expect(coerceToIsoString("2026-06-01T12:00:00.000Z")).toBe("2026-06-01T12:00:00.000Z");
    expect(coerceToIsoString(new Date("2026-06-01T12:00:00.000Z"))).toBe(
      "2026-06-01T12:00:00.000Z",
    );
  });

  it("returns undefined for invalid or missing values", () => {
    expect(coerceToIsoString(null)).toBeUndefined();
    expect(coerceToIsoString(undefined)).toBeUndefined();
    expect(coerceToIsoString("not-a-date")).toBeUndefined();
    expect(coerceToIsoString(new Date(Number.NaN))).toBeUndefined();
  });
});

describe("parseBid", () => {
  it("maps placedByUserId and autoBidStepAmount from API rows", () => {
    const bid = parseBid({
      id: "bid-1",
      lotId: "lot-1",
      placedByUserId: "user-1",
      amount: "110.00",
      isWinning: true,
      isAutoBid: true,
      maxAutoBidAmount: "500.00",
      autoBidStepAmount: "10.00",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(bid.placedByUserId).toBe("user-1");
    expect(bid.bidderId).toBe("user-1");
    expect(bid.autoBidStepAmount).toBe("10.00");
  });

  it("maps placedVia and clerkUserId from API rows", () => {
    const bid = parseBid({
      id: "bid-2",
      lotId: "lot-1",
      placedByUserId: "user-1",
      amount: "1700.00",
      isWinning: true,
      isAutoBid: false,
      placedVia: "saleroom",
      clerkUserId: "clerk-staff-uuid",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(bid.placedVia).toBe("saleroom");
    expect(bid.clerkUserId).toBe("clerk-staff-uuid");
  });
});

describe("parseItemSubmission", () => {
  it("maps legalEntityId from API rows for admin seller resolution", () => {
    const submission = parseItemSubmission({
      id: "sub-1",
      legalEntityId: "00000000-0000-4000-8000-000000000010",
      title: "Blue vase",
      description: null,
      images: [],
      categoryId: "cat-1",
      status: "submitted",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(submission.legalEntityId).toBe("00000000-0000-4000-8000-000000000010");
    expect(submission.sellerId).toBeUndefined();
  });
});
