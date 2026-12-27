import { laxViewport, productTitleTemplate } from "@auction/branding";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("./fonts", () => ({ montserrat: { variable: "m" }, outfit: { variable: "o" } }));
vi.mock("./globals.css", () => ({}));

import { renderToStaticMarkup } from "react-dom/server";
import RootLayout, { metadata, viewport } from "./layout";

describe("lax admin root layout metadata", () => {
  it("titles pages with the shared template and the product name", () => {
    expect(metadata.title).toEqual(productTitleTemplate("admin"));
    expect(metadata.title).toEqual({ default: "lax admin", template: "%s · lax admin" });
  });

  it("shares the toolbar colour with the other products", () => {
    expect(viewport).toEqual(laxViewport());
  });

  it("sets the shared UK English language on the page", async () => {
    const html = renderToStaticMarkup(await RootLayout({ children: null }));
    expect(html).toContain('lang="en-GB"');
  });
});
