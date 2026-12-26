import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/ui/lax", () => ({
  LaxDensityProvider: ({ density, children }: { density: string; children: ReactNode }) => (
    <div data-testid="density-provider" data-density={density}>
      {children}
    </div>
  ),
  laxDensityAttributes: (density: string) => ({ "data-lax-density": density }),
  Toaster: ({
    density,
    mobileOffset,
  }: {
    density: string;
    mobileOffset?: { bottom?: string };
  }) => (
    <div data-testid="toaster" data-density={density} data-bottom={mobileOffset?.bottom ?? ""} />
  ),
}));
vi.mock("./fonts", () => ({
  montserrat: { variable: "m" },
  outfit: { variable: "o" },
}));
vi.mock("./globals.css", () => ({}));

import RootLayout, { metadata } from "./layout";

describe("Account root layout", () => {
  it("lifts phone toasts above the docked tab bar, the same offset Bid, Shop and art use", () => {
    const html = renderToStaticMarkup(<RootLayout>{null}</RootLayout>);
    expect(html).toContain("calc(var(--lax-bottom-bar-space, 0px) + 1rem)");
    expect(html).toContain('data-density="client"');
  });

  it("sets the client density on the page and on the layers it opens", () => {
    const html = renderToStaticMarkup(<RootLayout>{null}</RootLayout>);
    expect(html).toContain('data-lax-density="client"');
    expect(html).toContain('data-testid="density-provider" data-density="client"');
  });

  it("adds the product to every page title once, through the template", () => {
    expect(metadata.title).toEqual({ default: "lax account", template: "%s · lax account" });
  });

  it("describes Account without naming products, so it needs no runtime configuration", () => {
    expect(metadata.description).toBe(
      "Manage your lax account: your details, password and two-step verification.",
    );
    expect(metadata.description).not.toMatch(/lax (bid|shop|art)/);
  });

  it("links favicons that ship in public/, so the head links do not 404", () => {
    const icons = metadata.icons as { icon: Array<{ url: string }>; apple: string };
    const urls = [...icons.icon.map((entry) => entry.url), icons.apple, "/favicon.ico"];
    expect(urls).toContain("/favicons/favicon-32x32.png");
    for (const url of urls) {
      const file = fileURLToPath(new URL(`../../public${url}`, import.meta.url));
      expect(existsSync(file), url).toBe(true);
    }
  });
});

describe("Account viewport", () => {
  it("takes the toolbar colours from the shared lax viewport, as before", async () => {
    const { viewport } = await import("./layout");
    expect(viewport).toEqual({
      themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#ffffff" },
        { media: "(prefers-color-scheme: dark)", color: "#121414" },
      ],
    });
  });
});
