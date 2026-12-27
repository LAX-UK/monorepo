import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LAX_LANG,
  LAX_PAGE_THEME_COLORS,
  laxThemeColorMetaTags,
  laxTitledProductName,
  laxViewport,
  laxWebManifest,
  productPageTitle,
  productTitleTemplate,
} from "../src/page-metadata.js";
import { LAX_PRODUCT_NAMES } from "../src/product-names.js";

const css = readFileSync(
  fileURLToPath(new URL("../public/lax-system.css", import.meta.url)),
  "utf8",
);

describe("LAX_LANG", () => {
  it("is UK English", () => {
    expect(LAX_LANG).toBe("en-GB");
  });
});

describe("productTitleTemplate", () => {
  it.each([
    ["bid", "%s · lax bid", "lax bid"],
    ["shop", "%s · lax shop", "lax shop"],
    ["art", "%s · lax art", "lax art"],
    ["account", "%s · lax account", "lax account"],
    ["admin", "%s · lax admin", "lax admin"],
  ] as const)("%s reads “Page · Product”", (product, template, fallback) => {
    expect(productTitleTemplate(product)).toEqual({ default: fallback, template });
  });

  it("keeps a product's own fallback title", () => {
    expect(productTitleTemplate("bid", { fallback: "LAX Bid by London Auction Xchange" })).toEqual({
      default: "LAX Bid by London Auction Xchange",
      template: "%s · lax bid",
    });
  });

  it("names every client product as LAX_PRODUCT_NAMES does", () => {
    for (const [product, name] of Object.entries(LAX_PRODUCT_NAMES)) {
      expect(laxTitledProductName(product as keyof typeof LAX_PRODUCT_NAMES)).toBe(name);
    }
  });
});

describe("productPageTitle", () => {
  it("adds the product once", () => {
    expect(productPageTitle("account", "Sign in")).toBe("Sign in · lax account");
    expect(productPageTitle("account", "Sign in · lax account")).toBe("Sign in · lax account");
    expect(productPageTitle("account", "Sign in · LAX Account")).toBe("Sign in · LAX Account");
    expect(productPageTitle("shop", "lax shop")).toBe("lax shop");
  });
});

describe("laxViewport", () => {
  it("matches the client page surface, --lax-page, in light and dark", () => {
    const page = /--lax-page:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(css);
    expect(page?.[1]).toBe(LAX_PAGE_THEME_COLORS.light);
    expect(page?.[2]).toBe(LAX_PAGE_THEME_COLORS.dark);
    expect(laxViewport()).toEqual({
      themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#ffffff" },
        { media: "(prefers-color-scheme: dark)", color: "#121414" },
      ],
    });
  });

  it("hands each caller its own copy", () => {
    const first = laxViewport();
    first.themeColor.pop();
    expect(laxViewport().themeColor).toHaveLength(2);
  });

  it("gives hosted sign-in the same colours as meta tags", () => {
    expect(laxThemeColorMetaTags()).toBe(
      [
        '  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">',
        '  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121414">',
      ].join("\n"),
    );
  });
});

describe("laxWebManifest", () => {
  it("installs under the product name, in UK English, with no orientation lock", () => {
    const manifest = laxWebManifest("shop", { description: "Prints and editions." });
    expect(manifest).toMatchObject({
      name: "lax shop",
      short_name: "lax shop",
      description: "Prints and editions.",
      start_url: "/",
      display: "standalone",
      lang: "en-GB",
    });
    expect(manifest).not.toHaveProperty("orientation");
  });

  it("uses the toolbar colour of laxViewport()", () => {
    const manifest = laxWebManifest("account");
    expect(manifest.theme_color).toBe(laxViewport().themeColor[0]?.color);
    expect(manifest.background_color).toBe(LAX_PAGE_THEME_COLORS.light);
  });

  it("uses the shared LAX icons unless the product serves its own", () => {
    expect(laxWebManifest("art").icons).toEqual([
      {
        src: "/favicons/android-chrome-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
    ]);
    const icons = [{ src: "/favicons/bid-512.png", sizes: "512x512", type: "image/png" }];
    expect(laxWebManifest("bid", { icons }).icons).toBe(icons);
    expect(laxWebManifest("bid")).not.toHaveProperty("description");
  });

  it("names lax admin", () => {
    expect(laxWebManifest("admin").name).toBe("lax admin");
  });
});

describe("laxOpenGraph", () => {
  it("names the product and uses its default card when the page has no image", async () => {
    const { laxOpenGraph } = await import("../src/page-metadata.js");
    expect(laxOpenGraph("shop", { title: "Prints" })).toEqual({
      type: "website",
      siteName: "lax shop",
      locale: "en_GB",
      title: "Prints",
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "lax shop" }],
    });
  });

  it("keeps the page's own images and type", async () => {
    const { laxOpenGraph } = await import("../src/page-metadata.js");
    const og = laxOpenGraph("art", { type: "article", images: ["/cover.jpg"] });
    expect(og.type).toBe("article");
    expect(og.images).toEqual(["/cover.jpg"]);
    expect(og.siteName).toBe("lax art");
  });
});
