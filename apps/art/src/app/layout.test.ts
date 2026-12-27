import { LAX_LANG, laxViewport, productTitleTemplate } from "@auction/branding";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/analytics/art-analytics-consent.client", () => ({}));
vi.mock("@/components/layout/art-footer", () => ({}));
vi.mock("@/components/layout/art-smooth-scroll.client", () => ({}));
vi.mock("@/components/layout/art-viewer-chrome-bars.client", () => ({}));
vi.mock("@/components/seo/art-json-ld", () => ({}));
vi.mock("@/components/viewer/art-viewer-chrome.client", () => ({}));
vi.mock("@/lib/layout/art-chrome.composer", () => ({}));
vi.mock("@/lib/media/catalogue-image.server", () => ({}));
vi.mock("@/lib/viewer/art-viewer-destinations.server", () => ({}));
vi.mock("@/lib/seo/art-structured-data", () => ({}));
vi.mock("@/env.server", () => ({
  isArtIndexingAllowed: () => true,
  loadArtEnv: () => ({}),
  loadArtStorefrontBaseUrl: () => new URL("https://art.example.test"),
}));
vi.mock("./fonts", () => ({ montserrat: { variable: "m" }, outfit: { variable: "o" } }));
vi.mock("./base.css", () => ({}));
vi.mock("./footer.css", () => ({}));

import { generateMetadata, viewport } from "./layout";

describe("lax art root layout metadata", () => {
  it("titles pages with the shared template and the product name", () => {
    const metadata = generateMetadata();
    expect(metadata.title).toEqual(productTitleTemplate("art"));
    expect(metadata.title).toEqual({ default: "lax art", template: "%s · lax art" });
  });

  it("shares the toolbar colour and the language with the other products", () => {
    expect(viewport).toEqual(laxViewport());
    expect(LAX_LANG).toBe("en-GB");
  });

  it("names the product and its default card in the social metadata", () => {
    const { openGraph } = generateMetadata();
    expect(openGraph).toMatchObject({ siteName: "lax art", locale: "en_GB" });
    expect(openGraph?.images).toEqual([
      { url: "/opengraph-image", width: 1200, height: 630, alt: "lax art" },
    ]);
  });
});
