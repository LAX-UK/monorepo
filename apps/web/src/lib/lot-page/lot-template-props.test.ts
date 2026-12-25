import type { Lot, Sale, WithSaleZone } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { toLotTemplateData } from "./lot-template-props";
import type { RoomContext } from "./room-strip";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://lax.example" }));

const NOW = new Date("2026-12-02T10:00:00Z");

function sale(over: Partial<Sale> = {}): Sale {
  return {
    id: "sale-1",
    title: "Winter sale",
    description: null,
    coverImages: [],
    categoryId: null,
    deliveryMode: "onsite",
    allowOnlineBidsBeforeGoLive: false,
    streamUrl: null,
    heroPresentation: "cover",
    heroVideoUrl: null,
    locationName: "The Saleroom",
    locationAddress: "12 King Street\nLondon",
    locationMapUrl: null,
    locationAddressLine1: null,
    locationAddressLine2: null,
    locationCity: null,
    locationCounty: null,
    locationPostcode: null,
    locationCountry: null,
    status: "scheduled",
    startTime: new Date("2026-12-12T14:00:00Z"),
    endTime: new Date("2026-12-12T20:00:00Z"),
    previewStartTime: null,
    timeZone: "Europe/London",
    buyerPremiumRate: "0.25",
    buyerPremiumTiers: null,
    terms: null,
    createdBy: "admin-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

const AUCTION = {
  id: "lot-1",
  title: "Harbour at dusk",
  description: "Oil on canvas.",
  lotNumber: 9,
  status: "scheduled",
  auctionType: "english",
  startingPrice: "1000.00",
  minBidIncrement: "50.00",
  startTime: new Date("2026-12-12T14:00:00Z"),
  images: [],
  imageAssets: [],
  marketingDetails: {},
} as unknown as WithSaleZone<Lot>;

function data(over: Partial<Parameters<typeof toLotTemplateData>[0]> = {}) {
  return toLotTemplateData({
    auction: AUCTION,
    lotPath: "/lot/harbour/lot-1",
    shareUrl: "https://lax.example/lot/harbour/lot-1",
    saleLifecycle: null,
    parentSale: { id: "sale-1", title: "Winter sale" },
    signedIn: false,
    watching: false,
    artist: null,
    documents: [],
    buyersPremium: null,
    viewer: null,
    now: NOW,
    ...over,
  });
}

describe("toLotTemplateData: the viewing card", () => {
  it("is built for an in-room-only sale with a venue", () => {
    const viewing = data({ viewingSale: sale() }).details.viewing;
    expect(viewing).toMatchObject({
      lotTitle: "Harbour at dusk",
      locationLine: expect.stringContaining("The Saleroom"),
    });
  });

  it("is built for a hybrid sale with a venue", () => {
    expect(data({ viewingSale: sale({ deliveryMode: "hybrid" }) }).details.viewing).toBeDefined();
  });

  it("is left out for an online sale, a sale with no venue and a sale that has ended", () => {
    expect(data({ viewingSale: sale({ deliveryMode: "online" }) }).details.viewing).toBeUndefined();
    expect(
      data({ viewingSale: sale({ locationName: null, locationAddress: null }) }).details.viewing,
    ).toBeUndefined();
    expect(data({ viewingSale: sale({ status: "ended" }) }).details.viewing).toBeUndefined();
    expect(data({ viewingSale: null }).details.viewing).toBeUndefined();
    expect(data().details.viewing).toBeUndefined();
  });
});

describe("toLotTemplateData: the room", () => {
  it("hands the room to the page's view source", () => {
    const room: RoomContext = { lots: [], watchHref: null, orderOfSaleHref: "/sales/winter" };
    expect(data({ room }).source.room).toBe(room);
    expect(data().source.room).toBeNull();
  });
});

describe("toLotTemplateData: the viewer's slides", () => {
  it("builds one slide for each picture on the server, named by the same alt text", () => {
    const auction = {
      ...AUCTION,
      images: ["/img/a.jpg", "/img/b.jpg"],
    } as unknown as WithSaleZone<Lot>;
    const { lot } = data({ auction });
    expect(lot.slides.map((slide) => slide.alt)).toEqual(lot.images.map((image) => image.alt));
    expect(lot.slides.map((slide) => slide.kind)).toEqual(["image", "image"]);
  });
});
