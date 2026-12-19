import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NoticeBanner } from "./notice-banner.js";

describe("NoticeBanner", () => {
  it("is a solid full-width bar with no radius or edge", () => {
    render(<NoticeBanner tone="warning" title="Viewing as Ada" />);
    const bar = screen.getByRole("status");
    expect(bar).toHaveAttribute("data-variant", "banner");
    expect(bar.className).toContain("w-full");
    expect(bar.className).toContain("bg-lax-ink");
    expect(bar.className).not.toContain("rounded");
    expect(bar.className).not.toContain("border");
  });

  it.each(["info", "success", "warning"] as const)(
    "draws the %s icon in the bar's on-ink colour, not a tone dot colour",
    (tone) => {
      render(<NoticeBanner tone={tone} title="Viewing as Ada" />);
      const bar = screen.getByRole("status");
      expect(bar.className).toContain("text-lax-on-ink");
      expect(bar.querySelector("svg")?.getAttribute("class")).not.toMatch(/-dot/);
    },
  );

  it("uses the red solid for a block, with its own on-colour, and announces it", () => {
    render(<NoticeBanner tone="danger" alert title="Suspended" />);
    const bar = screen.getByRole("alert");
    expect(bar.className).toContain("bg-lax-danger-solid");
    expect(bar.className).toContain("text-lax-on-danger");
  });

  it("names the bar by its title and renders detail and actions", () => {
    render(
      <NoticeBanner
        title="Viewing as Ada"
        titleAs="h2"
        actions={<button type="button">Stop</button>}
      >
        Changes are recorded.
      </NoticeBanner>,
    );
    expect(screen.getByRole("status", { name: "Viewing as Ada" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Viewing as Ada");
    expect(screen.getByText("Changes are recorded.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  });

  it("draws the focus ring in the bar's own on-colour", () => {
    const { rerender } = render(<NoticeBanner tone="danger" title="Impersonating" />);
    expect(screen.getByRole("status").className).toContain("[--lax-focus:var(--lax-on-danger)]");
    rerender(<NoticeBanner tone="info" title="Viewing as Ada" />);
    expect(screen.getByRole("status").className).toContain("[--lax-focus:var(--lax-on-ink)]");
  });

  it.each([
    ["light", "#b42318"],
    ["dark", "#c13a2e"],
  ])("keeps the white ring at 3:1 or more on the %s red (%s)", (_scheme, red) => {
    // --lax-on-danger is #ffffff in both schemes (packages/branding/public/lax-system.css).
    const channel = (hex: string, at: number) => {
      const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex: string) =>
      0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
    const ratio = 1.05 / (luminance(red) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });
});
