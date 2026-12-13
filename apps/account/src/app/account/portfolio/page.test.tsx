import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadAccountSessionOnce = vi.fn();
vi.mock("@/server/application/load-account-session", () => ({
  loadAccountSessionOnce: () => loadAccountSessionOnce(),
}));
vi.mock("@/components/account-shell", () => ({
  AccountShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}));
vi.mock("@/components/account-unavailable", () => ({
  AccountUnavailable: ({ retryHref }: { retryHref: string }) => (
    <p data-testid="unavailable">{retryHref}</p>
  ),
}));
vi.mock("@/components/portfolio-sections", () => ({
  PortfolioSections: () => <p data-testid="sections" />,
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

const { default: PortfolioPage } = await import("./page");

const render = async () => PortfolioPage({ searchParams: Promise.resolve({}) });

describe("PortfolioPage session branches", () => {
  beforeEach(() => loadAccountSessionOnce.mockReset());

  it("shows the unavailable state, with a way to retry, when the session store cannot be reached", async () => {
    loadAccountSessionOnce.mockResolvedValue({ status: "unavailable" });
    const html = renderToStaticMarkup(await render());
    expect(html).toContain('data-testid="unavailable"');
    expect(html).toContain("/account/portfolio");
    expect(html).not.toContain('data-testid="sections"');
  });

  it("redirects a signed-out visitor to sign in and back", async () => {
    loadAccountSessionOnce.mockResolvedValue({ status: "unsigned" });
    await expect(render()).rejects.toThrow("redirect:/api/auth/login?returnTo=/account/portfolio");
  });

  it("shows the title and streams the sections for a signed-in person", async () => {
    loadAccountSessionOnce.mockResolvedValue({ status: "ok" });
    const html = renderToStaticMarkup(await render());
    expect(html).toContain("<h1");
    expect(html).toContain("Portfolio");
    expect(html).toContain('data-testid="sections"');
  });
});
