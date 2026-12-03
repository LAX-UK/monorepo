import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { buildLotDetails, buildLotViewing, lotFactsLine } from "./lot-details";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://lax.example" }));

const SALE: Sale = {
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
};

describe("buildLotDetails", () => {
  it("builds the about text and only the facts the lot has", () => {
    const view = buildLotDetails({
      description: "Painted from the sea wall.\n\nPart of a series.",
      marketingDetails: {
        provenance: [
          { period: "2019", note: "The artist's studio" },
          { note: "Private collection" },
        ],
        conditionReport: { summary: "Good overall.", downloadUrl: "https://example.test/cr.pdf" },
      },
    });
    expect(view.about).toEqual(["Painted from the sea wall.", "Part of a series."]);
    expect(view.facts).toEqual([
      { label: "Provenance", text: "2019: The artist's studio; Private collection" },
      {
        label: "Condition",
        text: "Good overall.",
        links: [{ label: "Read the condition report", href: "https://example.test/cr.pdf" }],
      },
    ]);
  });

  it("lists documents with their links", () => {
    const view = buildLotDetails({
      description: null,
      marketingDetails: {},
      documents: [{ label: "Certificate", href: "https://example.test/c.pdf" }],
    });
    expect(view.facts).toEqual([
      {
        label: "Documents",
        text: "Available to read before you bid.",
        links: [{ label: "Certificate", href: "https://example.test/c.pdf" }],
      },
    ]);
  });

  it("is empty when the lot has nothing to say", () => {
    expect(buildLotDetails({ description: null, marketingDetails: {} })).toEqual({
      about: [],
      facts: [],
    });
  });
});

describe("lotFactsLine", () => {
  it("joins medium and size with a proper multiplication sign", () => {
    expect(lotFactsLine({ medium: "Oil on canvas", dimensions: "90 x 120 cm" })).toBe(
      "Oil on canvas · 90 × 120 cm",
    );
  });

  it("skips what is missing", () => {
    expect(lotFactsLine({ medium: null, dimensions: "90 x 120 cm" })).toBe("90 × 120 cm");
    expect(lotFactsLine({ medium: " ", dimensions: null })).toBeNull();
  });
});

describe("buildLotViewing", () => {
  const before = new Date("2026-12-02T10:00:00Z");

  it("describes the viewing for an in-room sale with a venue", () => {
    const view = buildLotViewing(SALE, "Coastal study", before);
    expect(view?.locationLine).toBe("The Saleroom, 12 King Street, London");
    expect(view?.scheduleLine).toBe("Sale Sat 12 Dec, 14:00 GMT.");
    expect(view?.directionsHref).toContain("google.com/maps");
    expect(view?.requestViewingHref).toMatch(/^mailto:/);
  });

  it("hands the client only the sale fields the calendar needs", () => {
    const view = buildLotViewing(SALE, "Coastal study", before);
    expect(Object.keys(view?.sale ?? {}).sort()).toEqual(["endTime", "id", "startTime", "title"]);
  });

  it("links the request to the sale page by its absolute address", () => {
    const href = buildLotViewing(SALE, "Coastal study", before)?.requestViewingHref ?? "";
    expect(decodeURIComponent(href)).toContain(
      "Sale page: https://lax.example/sales/winter-sale/sale-1",
    );
  });

  it("gives the viewing window and then the sale, in the sale's zone", () => {
    const view = buildLotViewing(
      { ...SALE, previewStartTime: new Date("2026-12-07T10:00:00Z") },
      "Coastal study",
      before,
    );
    expect(view?.scheduleLine).toBe(
      "Viewing Mon 7 – Sat 12 Dec, 10:00–14:00. Sale Sat 12 Dec, 14:00 GMT.",
    );
  });

  it("names a viewing across two months in full", () => {
    const view = buildLotViewing(
      {
        ...SALE,
        startTime: new Date("2027-01-02T14:00:00Z"),
        endTime: new Date("2027-01-02T20:00:00Z"),
        previewStartTime: new Date("2026-12-30T10:00:00Z"),
      },
      "Coastal study",
      before,
    );
    expect(view?.scheduleLine).toBe(
      "Viewing Wed 30 Dec – Sat 2 Jan 2027, 10:00–14:00. Sale Sat 2 Jan 2027, 14:00 GMT.",
    );
  });

  it("writes every time in the sale's own zone", () => {
    const view = buildLotViewing(
      {
        ...SALE,
        timeZone: "America/New_York",
        previewStartTime: new Date("2026-12-07T15:00:00Z"),
      },
      "Coastal study",
      before,
    );
    expect(view?.scheduleLine).toBe(
      "Viewing Mon 7 – Sat 12 Dec, 10:00–09:00. Sale Sat 12 Dec, 09:00 EST.",
    );
  });

  it("prefers the sale's own map link for directions", () => {
    const view = buildLotViewing(
      { ...SALE, locationMapUrl: "https://maps.test/x" },
      "Study",
      before,
    );
    expect(view?.directionsHref).toBe("https://maps.test/x");
  });

  it("is absent once the sale has ended", () => {
    expect(buildLotViewing({ ...SALE, status: "ended" }, "Study", before)).toBeNull();
    expect(buildLotViewing(SALE, "Study", new Date("2026-12-13T00:00:00Z"))).toBeNull();
  });

  it("is absent for an online sale or one with no venue", () => {
    expect(buildLotViewing({ ...SALE, deliveryMode: "online" }, "Study", before)).toBeNull();
    expect(
      buildLotViewing({ ...SALE, locationName: null, locationAddress: null }, "Study", before),
    ).toBeNull();
  });
});
