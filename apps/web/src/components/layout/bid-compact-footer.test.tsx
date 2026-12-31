import { BidCompactFooter } from "@/components/layout/bid-compact-footer";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics/consent/context", () => ({
  useConsent: () => ({ openPreferences: vi.fn() }),
}));

describe("BidCompactFooter", () => {
  it("names lax bid's documents, then cookie settings and help", () => {
    render(<BidCompactFooter />);
    const nav = within(screen.getByRole("contentinfo")).getByRole("navigation", {
      name: "Legal and help",
    });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Privacy notice", "Terms", "Help"]);
    expect(within(nav).getByRole("button", { name: "Cookie settings" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/faq");
  });

  it("draws cookie settings with the same link class as its sibling links", () => {
    render(<BidCompactFooter />);
    const cookie = screen.getByRole("button", { name: "Cookie settings" });
    const help = screen.getByRole("link", { name: "Help" });
    expect(cookie.className).toContain(help.className);
    expect(cookie.className).not.toContain("font-semibold");
  });
});
