import { LAX_LANG, laxViewport, productTitleTemplate } from "@auction/branding";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/layout/shop-smooth-scroll.client", () => ({}));
vi.mock("@/components/shop-footer", () => ({}));
vi.mock("@/components/shop-header", () => ({}));
vi.mock("@/components/shop-transient-notices.client", () => ({}));
vi.mock("@/components/silent-sign-in-notice.client", () => ({}));
vi.mock("@/lib/ecosystem/product-directory.server", () => ({
  isShopIndexingAllowed: () => true,
  loadShopCrossProductFooterLinks: () => [],
  loadShopStorefrontBaseUrl: () => new URL("https://shop.example.test"),
}));
vi.mock("@/lib/fedcm/resolve-silent-fedcm-props.server", () => ({}));
vi.mock("@/lib/fedcm/silent-fedcm-bootstrap.client", () => ({}));
vi.mock("@/lib/media/catalogue-image.server", () => ({}));
vi.mock("@/lib/policies/shop-policy-publication.server", () => ({}));
vi.mock("@/lib/shop-footer-account-state", () => ({}));
vi.mock("@/lib/shop-identity.server", () => ({}));
vi.mock("@/lib/shop-viewer-state.server", () => ({}));
vi.mock("./fonts", () => ({ montserrat: { variable: "m" }, outfit: { variable: "o" } }));
vi.mock("./account.css", () => ({}));
vi.mock("./orders.css", () => ({}));
vi.mock("./commerce.css", () => ({}));
vi.mock("./base.css", () => ({}));
vi.mock("./catalogue.css", () => ({}));
vi.mock("./edition-card.css", () => ({}));
vi.mock("./footer.css", () => ({}));
vi.mock("./header.css", () => ({}));
vi.mock("./home.css", () => ({}));
vi.mock("./product.css", () => ({}));
vi.mock("./release-alerts.css", () => ({}));
vi.mock("./edition-page.css", () => ({}));
vi.mock("./state.css", () => ({}));
vi.mock("./elements.css", () => ({}));

import { generateMetadata, viewport } from "./layout";

describe("lax shop root layout metadata", () => {
  it("titles pages with the shared template and the product name", () => {
    const metadata = generateMetadata();
    expect(metadata.title).toEqual(productTitleTemplate("shop"));
    expect(metadata.title).toEqual({ default: "lax shop", template: "%s · lax shop" });
  });

  it("shares the toolbar colour and the language with the other products", () => {
    expect(viewport).toEqual(laxViewport());
    expect(LAX_LANG).toBe("en-GB");
  });

  it("names the product and its default card in the social metadata", () => {
    const { openGraph } = generateMetadata();
    expect(openGraph).toMatchObject({ siteName: "lax shop", locale: "en_GB" });
    expect(openGraph?.images).toEqual([
      { url: "/opengraph-image", width: 1200, height: 630, alt: "lax shop" },
    ]);
  });
});
