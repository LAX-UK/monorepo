import { artworkDetail } from "@/lib/testing/fake-art-services";
import { toDecimalAmount } from "@auction/ui/lib/money-parse";
import { describe, expect, it } from "vitest";
import {
  artSiteJsonLd,
  artworkJsonLd,
  helpArticleJsonLd,
  storyJsonLd,
} from "./art-structured-data";

const SITE = new URL("https://www.thelax.art/");

describe("Art structured data", () => {
  it("describes the gallery at its London address with catalogue search", () => {
    const [organization, gallery, website] = artSiteJsonLd(SITE);
    expect(organization).toMatchObject({ "@type": "Organization", url: "https://www.thelax.art" });
    expect(gallery).toMatchObject({
      "@type": "ArtGallery",
      address: { streetAddress: "156 New Cavendish Street", postalCode: "W1W 6YW" },
    });
    expect(website).toMatchObject({
      potentialAction: {
        target: { urlTemplate: "https://www.thelax.art/artworks?q={search_term_string}" },
      },
    });
  });

  it("names the gallery as the family does and keeps its former name for searches", () => {
    const [organization, gallery, website] = artSiteJsonLd(SITE);
    for (const entry of [organization, gallery, website]) {
      expect(entry).toMatchObject({ name: "lax art" });
      expect(entry?.alternateName).toContain("lax.art");
    }
  });

  it("publishes the gallery's opening hours, phone and contact address on the gallery entry", () => {
    const gallery = artSiteJsonLd(SITE)[1];
    expect(gallery).toMatchObject({
      email: "info@thelax.art",
      openingHoursSpecification: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "10:00",
        closes: "19:00",
      },
    });
  });

  it("links London Art Exchange's own social profiles and never the auction company's", () => {
    const nodes = artSiteJsonLd(SITE);
    const withProfiles = nodes.filter((node) => "sameAs" in node);
    expect(withProfiles.length).toBeGreaterThan(0);
    for (const node of withProfiles) {
      expect(node.sameAs).toEqual([
        "https://www.youtube.com/@LondonArtExchange",
        "https://www.instagram.com/thelondonartexchange/",
        "https://x.com/TheLAX_art",
        "https://www.tiktok.com/@thelax_art",
      ]);
    }
    for (const node of nodes) {
      expect(JSON.stringify(node)).not.toMatch(
        /londonauctionxchange|lax\.bid|london-auction-xchange/,
      );
    }
  });

  it("marks up an original without inventing a price", () => {
    const [artwork, breadcrumb] = artworkJsonLd(artworkDetail({ heightCm: 50 }), SITE);
    expect(artwork).toMatchObject({
      "@type": "VisualArtwork",
      name: "Warm Basket",
      url: "https://www.thelax.art/artworks/warm-basket",
      image: ["https://www.thelax.art/warm-basket.webp"],
      creator: { name: "Flora Powers", url: "https://www.thelax.art/artists/flora-powers" },
      artform: "Painting",
      artMedium: "Oil on linen",
      dateCreated: "2024",
      height: { value: 50, unitCode: "CMT" },
    });
    expect(artwork).not.toHaveProperty("offers");
    expect(artwork).not.toHaveProperty("width");
    expect(breadcrumb).toMatchObject({ "@type": "BreadcrumbList" });
  });

  it("offers a priced edition and reports sell-outs", () => {
    const edition = artworkDetail({
      eligibleForEditionAllocation: true,
      printPricePence: 45000,
      availability: { totalEditions: 10, state: "sold_out" },
    });
    expect(artworkJsonLd(edition, SITE)[0]?.offers).toMatchObject({
      price: "450.00",
      priceCurrency: "GBP",
      availability: "https://schema.org/SoldOut",
      seller: {
        name: "lax art",
        alternateName: ["lax.art"],
        legalName: "London Art Exchange Ltd",
      },
    });
  });

  describe("edition price", () => {
    const priceOf = (printPricePence: number) =>
      (
        artworkJsonLd(
          artworkDetail({
            eligibleForEditionAllocation: true,
            printPricePence,
            availability: { totalEditions: 10, state: "available" },
          }),
          SITE,
        )[0]?.offers as { price: string }
      ).price;

    it("is the plain decimal amount: no grouping, no symbol, two places", () => {
      expect(priceOf(123450)).toBe("1234.50");
      expect(priceOf(1000000)).toBe("10000.00");
      expect(priceOf(99999999)).toBe("999999.99");
      expect(priceOf(5)).toBe("0.05");
      expect(priceOf(0)).toBe("0.00");
      expect(priceOf(123450)).not.toMatch(/[,£\s]/);
    });

    it("is the same string the schema.org price has always been, for every price", () => {
      const differs: number[] = [];
      for (let pence = 0; pence <= 250_000; pence += 1) {
        if (toDecimalAmount(pence) !== (pence / 100).toFixed(2)) differs.push(pence);
      }
      expect(differs).toEqual([]);
    });

    it("refuses a part-penny amount instead of rounding it", () => {
      expect(() => toDecimalAmount(267.5)).toThrow(RangeError);
    });
  });

  it("marks up a story as an article", () => {
    const [article] = storyJsonLd(
      {
        slug: "news",
        kind: "article",
        title: "Gallery news",
        standfirst: "Spring opening.",
        coverUrl: "https://cdn.test/cover.jpg",
        featured: false,
        videoUrl: null,
        body: [],
        seoTitle: null,
        seoDescription: null,
      },
      SITE,
    );
    expect(article).toMatchObject({
      "@type": "Article",
      headline: "Gallery news",
      description: "Spring opening.",
      image: ["https://cdn.test/cover.jpg"],
      url: "https://www.thelax.art/stories/news",
      publisher: { name: "lax art", alternateName: ["lax.art"] },
    });
  });

  it("marks a help answer up as a FAQ page with its plain-text answer", () => {
    const [faq, breadcrumb] = helpArticleJsonLd(
      {
        slug: "how-do-i-pay",
        question: "How do I pay?",
        categorySlug: "buying",
        categoryTitle: "Buying",
        answer: [
          { type: "heading", level: 2, text: "Cards" },
          { type: "richText", spans: [{ text: "Pay by " }, { text: "card", marks: ["bold"] }] },
          { type: "image", mediaKey: "https://example.test/a.webp" },
        ],
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
      SITE,
    );
    expect(faq).toMatchObject({
      "@type": "FAQPage",
      url: "https://www.thelax.art/help/how-do-i-pay",
      mainEntity: [
        {
          "@type": "Question",
          name: "How do I pay?",
          acceptedAnswer: { "@type": "Answer", text: "Cards Pay by card" },
        },
      ],
    });
    expect(JSON.stringify(breadcrumb)).toContain("https://www.thelax.art/help?category=buying");
  });
});
