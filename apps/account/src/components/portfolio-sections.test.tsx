import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadPortfolioPageItems = vi.fn();
vi.mock("@/server/application/load-portfolio-page", () => ({
  loadPortfolioPageItems: () => loadPortfolioPageItems(),
}));
vi.mock("@/server/container", () => ({
  getLaxAccountContainer: () => ({ config: { mediaOrigins: [] }, offered: { products: [] } }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

const { PortfolioSections } = await import("./portfolio-sections");

describe("PortfolioSections", () => {
  beforeEach(() => loadPortfolioPageItems.mockReset());

  it("shows the unavailable state without a second shell, header or h1", async () => {
    loadPortfolioPageItems.mockResolvedValue({ status: "unavailable" });
    const html = renderToStaticMarkup(await PortfolioSections({ params: {} }));
    expect(html).toContain("We can’t reach your account right now");
    expect(html).toContain('href="/account/portfolio"');
    expect(html).not.toContain("<header");
    expect(html).not.toContain("<footer");
    expect(html.split("<h1").length - 1).toBeLessThanOrEqual(1);
  });

  it("sends a signed-out person to sign in and back", async () => {
    loadPortfolioPageItems.mockResolvedValue({ status: "unsigned" });
    await expect(PortfolioSections({ params: {} })).rejects.toThrow(
      "redirect:/api/auth/login?returnTo=/account/portfolio",
    );
  });
});
