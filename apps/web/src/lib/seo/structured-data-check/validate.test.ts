import { describe, expect, it } from "vitest";
import {
  extractJsonLdScripts,
  validateHtml,
  validateJsonLd,
  validateJsonLdText,
  validateSitemapXml,
} from "./validate";

const goodEvent = {
  "@context": "https://schema.org",
  "@type": "Event",
  name: "Autumn Sale",
  description: "Fine art.",
  startDate: "2026-12-01T10:00:00.000Z",
  endDate: "2026-12-02T10:00:00.000Z",
  image: ["https://media.example.test/c.jpg"],
  eventStatus: "https://schema.org/EventScheduled",
  eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
  organizer: { "@type": "Organization", name: "LAX", url: "https://bid.example.test" },
  location: { "@type": "VirtualLocation", url: "https://bid.example.test/sales/autumn" },
  url: "https://bid.example.test/sales/autumn",
};

const messages = (list: { message: string }[]) => list.map((f) => f.message).join("\n");

describe("validateJsonLd", () => {
  it("passes a complete Event with no findings", () => {
    const report = validateJsonLd(goodEvent);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
  });

  it("fails an Event missing startDate and location, naming the property", () => {
    const { startDate: _s, location: _l, ...bad } = goodEvent;
    const report = validateJsonLd(bad);
    expect(messages(report.errors)).toContain('"startDate"');
    expect(messages(report.errors)).toContain('"location"');
  });

  it("warns, not fails, on a missing recommended property", () => {
    const { image: _i, ...rest } = goodEvent;
    const report = validateJsonLd(rest);
    expect(report.errors).toEqual([]);
    expect(messages(report.warnings)).toContain('"image"');
  });

  it("treats empty strings and empty arrays as missing", () => {
    const report = validateJsonLd({ ...goodEvent, name: " ", location: [] });
    expect(messages(report.errors)).toContain('"name"');
    expect(messages(report.errors)).toContain('"location"');
  });

  it("rejects a relative url and a malformed date", () => {
    const report = validateJsonLd({ ...goodEvent, url: "/sales/autumn", startDate: "tomorrow" });
    expect(messages(report.errors)).toContain("not an absolute URL");
    expect(messages(report.errors)).toContain("not an ISO 8601 date");
  });

  it("requires a Place location to carry an address", () => {
    const report = validateJsonLd({
      ...goodEvent,
      location: { "@type": "Place", name: "Saleroom" },
    });
    expect(messages(report.errors)).toContain('Place is missing required "address"');
  });

  it("validates Events nested in an ItemList, and the ListItem position", () => {
    const list = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: [
        { "@type": "ListItem", position: 1, item: goodEvent },
        { "@type": "ListItem", item: { ...goodEvent, name: "" } },
      ],
    };
    const report = validateJsonLd(list);
    expect(messages(report.errors)).toContain('ListItem is missing required "position"');
    expect(messages(report.errors)).toContain('Event is missing required "name"');
    expect(report.errors.every((f) => f.path.includes("itemListElement[1]"))).toBe(true);
  });

  it("requires a name on breadcrumb items but not on carousel items", () => {
    const crumbs = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [{ "@type": "ListItem", position: 1, item: "https://bid.example.test/" }],
    };
    expect(messages(validateJsonLd(crumbs).errors)).toContain('missing required "name"');
  });

  it("requires price and priceCurrency on an Offer, and warns on a Product with no offer", () => {
    const product = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Lot",
      description: "d",
      image: ["https://media.example.test/l.jpg"],
    };
    expect(validateJsonLd(product).errors).toEqual([]);
    expect(messages(validateJsonLd(product).warnings)).toContain('"offers"');
    const bad = validateJsonLd({ ...product, offers: { "@type": "Offer" } });
    expect(messages(bad.errors)).toContain('"price"');
    expect(messages(bad.errors)).toContain('"priceCurrency"');
  });

  it("applies the Person rule to a [Person, VisualArtist] node", () => {
    const report = validateJsonLd({
      "@context": "https://schema.org",
      "@type": ["Person", "VisualArtist"],
    });
    expect(messages(report.errors)).toContain('Person is missing required "name"');
  });

  it("requires @context and @type", () => {
    expect(messages(validateJsonLd({ name: "x" }).errors)).toContain("@context");
    expect(messages(validateJsonLd({ "@context": "https://schema.org" }).errors)).toContain(
      "@type",
    );
  });

  it("reads an @graph", () => {
    const report = validateJsonLd({
      "@context": "https://schema.org",
      "@graph": [{ "@type": "Event" }],
    });
    expect(messages(report.errors)).toContain('Event is missing required "name"');
  });
});

describe("validateJsonLdText", () => {
  it("fails on invalid JSON", () => {
    expect(messages(validateJsonLdText("{not json").errors)).toContain("invalid JSON");
  });

  it("reads the \\u003c escaping the builders use", () => {
    const text = JSON.stringify({ ...goodEvent, name: "A <b> sale" }).replace(/</g, "\\u003c");
    expect(validateJsonLdText(text).errors).toEqual([]);
  });
});

describe("validateHtml", () => {
  const page = (...scripts: string[]) =>
    `<html><head>${scripts
      .map((s) => `<script type="application/ld+json">${s}</script>`)
      .join("")}</head></html>`;

  it("extracts and validates every script", () => {
    const html = page(
      JSON.stringify(goodEvent),
      JSON.stringify({ ...goodEvent, startDate: undefined }),
    );
    expect(extractJsonLdScripts(html)).toHaveLength(2);
    const report = validateHtml(html, "sale");
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]?.path).toContain("sale#1");
  });

  it("fails a page with no JSON-LD", () => {
    expect(messages(validateHtml("<html></html>", "home").errors)).toContain(
      "no application/ld+json",
    );
  });
});

describe("validateSitemapXml", () => {
  const xml = (inner: string) =>
    `<urlset><url><loc>https://bid.example.test/lots/a</loc>${inner}</url></urlset>`;

  it("accepts an absolute https image:loc", () => {
    const ok = xml(
      "<image:image><image:loc>https://media.example.test/a.jpg</image:loc></image:image>",
    );
    expect(validateSitemapXml(ok).errors).toEqual([]);
  });

  it("rejects a relative, http or missing image:loc and an unescaped ampersand", () => {
    const rel = validateSitemapXml(xml("<image:image><image:loc>/a.jpg</image:loc></image:image>"));
    const http = validateSitemapXml(
      xml("<image:image><image:loc>http://m.test/a.jpg</image:loc></image:image>"),
    );
    const none = validateSitemapXml(xml("<image:image></image:image>"));
    const amp = validateSitemapXml(
      xml("<image:image><image:loc>https://m.test/a.jpg?x=1&y=2</image:loc></image:image>"),
    );
    expect(rel.errors).toHaveLength(1);
    expect(http.errors).toHaveLength(1);
    expect(messages(none.errors)).toContain("no <image:loc>");
    expect(messages(amp.errors)).toContain("unescaped &");
  });

  it("rejects a relative page loc", () => {
    expect(
      validateSitemapXml("<urlset><url><loc>/lots/a</loc></url></urlset>").errors,
    ).toHaveLength(1);
  });
});
