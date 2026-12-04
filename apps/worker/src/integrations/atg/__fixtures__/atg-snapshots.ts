import type { AtgRemoteAuction } from "../atg-gateway.js";
import type { AtgLotSnapshot, AtgSaleSnapshot, AtgSyncConfig } from "../atg-types.js";

export const testAtgConfig: AtgSyncConfig = {
  fees: {
    buyersPremiumVatRate: 20,
    // Live: 5 is a test-only value; ATG has not given a live-auction surcharge.
    internetSurchargeRate: { Timed: 3, Live: 5 },
    internetSurchargeVatRate: 20,
  },
  houseVenue: {
    addressLine1: "1 House Street",
    addressLine2: null,
    city: "London",
    postcode: "W1 9ZZ",
    country: "United Kingdom",
  },
  platformCode: "LAX",
  clientId: "client-1",
  incrementSetId: "inc-1",
  defaultCategory: "Fine Art",
  artistPlacement: "description",
  currency: "GBP",
  countryCode: "UK",
  mediaBaseUrl: "https://media.example/",
  maxImagesPerLot: 3,
};

export function testLot(overrides: Partial<AtgLotSnapshot> = {}): AtgLotSnapshot {
  return {
    id: "lot-1",
    lotNumber: 1,
    title: "Untitled (Blue)",
    description: "Signed lower right.",
    medium: "Oil on canvas",
    dimensions: "60 x 50 cm",
    artistName: "Jane Painter",
    images: ["lots/lot-1/a.jpg"],
    startingPrice: "500.00",
    reservePrice: "800.00",
    buyNowPrice: null,
    buyerPremiumRate: "0.2500",
    endTime: new Date("2026-11-01T18:00:00Z"),
    marketingDetails: { estimate: { low: "800", high: "1200", currency: "GBP" } },
    updatedAt: new Date("2026-10-01T00:00:00Z"),
    ...overrides,
  };
}

export function testSale(overrides: Partial<AtgSaleSnapshot> = {}): AtgSaleSnapshot {
  return {
    id: "sale-1",
    title: "Autumn Contemporary",
    description: "Viewing by appointment.",
    terms: "Standard terms apply.",
    startTime: new Date("2026-10-20T10:00:00Z"),
    endTime: new Date("2026-11-01T18:00:00Z"),
    timeZone: "Europe/London",
    saleStatus: "draft",
    buyerPremiumRate: "0.2500",
    buyerPremiumTiers: null,
    locationAddressLine1: "1 Gallery Road",
    locationAddressLine2: null,
    locationCity: "London",
    locationPostcode: "W1 1AA",
    locationCountry: "United Kingdom",
    cancelled: false,
    updatedAt: new Date("2026-10-01T00:00:00Z"),
    atgSettings: { auctionType: "Timed", distribution: "private_test" },
    lots: [testLot()],
    ...overrides,
  };
}

/** An auction as ATG reports it before staff touch it; ATG returned no fee fields. */
export function testRemoteAuction(overrides: Partial<AtgRemoteAuction> = {}): AtgRemoteAuction {
  return {
    atgAuctionId: "atg-auction-1",
    clientsAuctionId: "sale-1",
    isApproved: false,
    isPublished: false,
    statusCode: 0,
    timedDates: { startsAt: null, endsAt: null },
    liveDates: { startsAt: null, endsAt: null },
    rawDates: null,
    fees: {
      buyersPremium: null,
      buyersPremiumVatRate: null,
      internetSurchargeRate: null,
      internetSurchargeVatRate: null,
    },
    ...overrides,
  };
}
