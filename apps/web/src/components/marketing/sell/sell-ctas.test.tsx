import { SellClosingCta } from "@/components/marketing/sell/sell-closing-cta";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const trackSellCtaClick = vi.fn();

vi.mock("@/lib/analytics/sell-funnel", () => ({
  trackSellCtaClick: (source: string) => trackSellCtaClick(source),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  trackSellCtaClick.mockClear();
});

describe("SellClosingCta", () => {
  it("renders the two actions as kit buttons, full width on a phone", () => {
    render(<SellClosingCta source="sell_closing" categorySlug="watches" />);
    const sell = screen.getByRole("link", { name: "Start a submission" });
    const talk = screen.getByRole("link", { name: "Talk to a specialist" });
    expect(sell.className).toContain("bg-lax-ink");
    expect(sell.className).toContain("max-md:w-full");
    expect(talk.className).toContain("border-lax-control-edge");
    expect(talk.className).toContain("max-md:w-full");
    expect(sell.getAttribute("href")).toContain("watches");
  });

  it("still reports the click on the sell link", () => {
    render(<SellClosingCta source="sell_closing" />);
    const link = screen.getByRole("link", { name: "Start a submission" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(trackSellCtaClick).toHaveBeenCalledWith("sell_closing");
  });
});

describe("the Sell pages' main action", () => {
  it("uses the words the header's Sell menu uses", async () => {
    const { getMarketingMegaMenuSections } = await import("@/lib/marketing/mega-menu-catalog");
    const { SELL_START_LABEL } = await import("@/lib/marketing/sell-intake");
    const sell = getMarketingMegaMenuSections().find((s) => s.id === "sell");
    expect(sell?.items.some((item) => item.label === SELL_START_LABEL)).toBe(true);
    render(<SellClosingCta source="sell_closing" />);
    expect(screen.getByRole("link", { name: SELL_START_LABEL })).toBeInTheDocument();
  });
});
