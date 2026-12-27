// Runs every JSON-LD builder against fixture data and holds the output to Google's
// required properties (rules.ts). No network: nothing here talks to Google.
import type { Lot, Sale, SaleDayMedia } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  breadcrumbJsonLd,
  creatorJsonLd,
  faqPageJsonLd,
  homeUpcomingItemListJsonLd,
  itemListJsonLd,
  localBusinessJsonLd,
  lotProductJsonLd,
  organizationJsonLd,
  policyHubPageJsonLd,
  saleDayGalleryJsonLd,
  saleEventJsonLd,
  saleRecordingVideoJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from "../jsonld";
import { type Report, validateJsonLd, validateJsonLdText } from "./validate";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://bid.example.test" }));

const BASE = "https://bid.example.test";

const sale = (overrides: Partial<Sale> = {}): Sale =>
  ({
    id: "s1",
    slug: "autumn-sale",
    title: "Autumn Sale",
    description: "Fine art.",
    status: "scheduled",
    deliveryMode: "online",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-02T10:00:00.000Z",
    coverImages: ["uploads/cover.jpg"],
    locationName: "Saleroom",
    locationAddressLine1: "1 High St",
    locationCity: "London",
    locationPostcode: "N1 1AA",
    locationCountry: "GB",
    ...overrides,
  }) as unknown as Sale;

const lot = (overrides: Partial<Lot> = {}): Lot =>
  ({
    id: "11111111-1111-4111-8111-111111111111",
    title: "Screenprint in colours",
    description: "Signed.",
    images: ["https://media.example.test/uploads/lot.jpg"],
    status: "active",
    startingPrice: "4500.00",
    currentPrice: "5000.00",
    endTime: new Date("2026-12-13T19:00:00Z"),
    marketingDetails: {},
    ...overrides,
  }) as unknown as Lot;

const expectNoErrors = (report: Report, label: string) => {
  expect(
    report.errors.map((e) => `${e.path}: ${e.message}`),
    label,
  ).toEqual([]);
};

/** Builders return objects, or the JSON text `jsonLdScript` writes into the page; check both forms. */
const check = (label: string, ld: unknown) => {
  expectNoErrors(validateJsonLd(ld, label), label);
  expectNoErrors(validateJsonLdText(JSON.stringify(ld), label), label);
};

describe("JSON-LD builders meet Google's required properties", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it.each(["online", "onsite", "hybrid"] as const)("sale Event (%s)", (deliveryMode) => {
    check(`sale ${deliveryMode}`, saleEventJsonLd(sale({ deliveryMode })));
  });

  it("sale Event with no cover image only warns", () => {
    const report = validateJsonLd(saleEventJsonLd(sale({ coverImages: [] })));
    expectNoErrors(report, "no cover");
    expect(report.warnings.map((w) => w.message).join()).toContain('"image"');
  });

  it("sale recording VideoObject", () => {
    check(
      "recording",
      saleRecordingVideoJsonLd(
        sale({ status: "ended" }),
        "https://www.youtube.com/embed/x",
        `${BASE}/p.jpg`,
      ),
    );
  });

  it("sale-day ImageGallery", () => {
    const media = [
      { mediaType: "image", src: "uploads/a.jpg", alt: "Room" },
      { mediaType: "video", src: "uploads/v.mp4", posterSrc: "uploads/v.jpg" },
    ] as unknown as SaleDayMedia[];
    check("gallery", saleDayGalleryJsonLd(sale({ status: "ended" }), media));
  });

  it.each([
    ["LAX lot, live", {}],
    ["LAX lot, catalogue only", { catalogueOnly: true }],
    [
      "ATG lot, open",
      { catalogueOnly: true, atgOffer: { availability: "https://schema.org/InStock" } },
    ],
  ])("lot Product: %s", (label, opts) => {
    check(label, lotProductJsonLd(lot(), { artistName: "A. Artist", ...opts }));
  });

  it("lot Product for a closed ATG lot has no offer and only warns", () => {
    const ld = lotProductJsonLd(lot(), { catalogueOnly: true, atgOffer: null });
    const report = validateJsonLd(ld);
    expectNoErrors(report, "closed ATG lot");
    expect(report.warnings.map((w) => w.message).join()).toContain('"offers"');
  });

  it("home upcoming ItemList of Events", () => {
    const ld = homeUpcomingItemListJsonLd([
      sale(),
      sale({ id: "s2", title: "Winter Sale", deliveryMode: "onsite" }),
    ]);
    expect(ld.itemListElement).toHaveLength(2);
    check("home itemlist", ld);
  });

  it("home page: WebPage, BreadcrumbList and Organization", () => {
    check(
      "webpage",
      webPageJsonLd({ url: `${BASE}/`, name: "LAX", description: "d", breadcrumbId: `${BASE}/#b` }),
    );
    check("breadcrumb", breadcrumbJsonLd([{ name: "Home", path: "/" }], { graphId: `${BASE}/#b` }));
    check("organization", organizationJsonLd());
    check("website", websiteJsonLd());
    check("localBusiness", localBusinessJsonLd());
  });

  it("policy hub page graph", () => {
    check(
      "policy",
      JSON.parse(
        policyHubPageJsonLd({
          path: "/terms",
          breadcrumbName: "Terms",
          pageName: "Terms",
          description: "d",
        }),
      ),
    );
  });

  it("catalogue ItemList and FAQPage", () => {
    check("itemList", itemListJsonLd([{ name: "Lot 1", url: `${BASE}/lots/1` }]));
    check("faq", faqPageJsonLd([{ question: "Q?", answer: "A." }]));
  });

  it.each(["visual_artist", "brand", null] as const)("creator JSON-LD (%s)", (kind) => {
    check(
      `creator ${kind}`,
      creatorJsonLd({
        kind: kind as never,
        name: "Creator",
        url: `${BASE}/artists/c`,
        image: `${BASE}/c.jpg`,
      }),
    );
  });
});

describe("known gaps in builder output", () => {
  it("an onsite sale with no usable address emits a Place without the address Google requires", () => {
    const report = validateJsonLd(
      saleEventJsonLd(
        sale({
          deliveryMode: "onsite",
          locationAddressLine1: null,
          locationCity: null,
          locationPostcode: null,
        } as never),
      ),
    );
    expect(report.errors.map((e) => e.message).join()).toContain(
      'Place is missing required "address"',
    );
  });

  it("a VideoObject with no thumbnail fails, which is why the sale page skips it without a cover", () => {
    const report = validateJsonLd(saleRecordingVideoJsonLd(sale(), "https://e.test/x", null));
    expect(report.errors.map((e) => e.message).join()).toContain('"thumbnailUrl"');
  });
});
