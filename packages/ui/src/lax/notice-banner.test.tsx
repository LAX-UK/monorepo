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
});
