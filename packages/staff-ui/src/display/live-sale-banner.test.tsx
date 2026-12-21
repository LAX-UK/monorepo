import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type LiveSale, LiveSaleBanner } from "./live-sale-banner.js";

const sale = (over: Partial<LiveSale> = {}): LiveSale => ({
  id: "1",
  title: "Fine Wine",
  department: "Wine",
  cover: null,
  countdown: "First lot closes in 3h 28m",
  bids: "412",
  bidders: "96",
  ...over,
});

async function axeViolations(container: HTMLElement) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => v.id);
}

describe("LiveSaleBanner", () => {
  it("draws nothing when no sale is live", () => {
    const { container } = render(<LiveSaleBanner sales={[]} Link={PlainLink} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows at most three sales with the caller's countdown, figures and actions", () => {
    render(
      <LiveSaleBanner
        Link={PlainLink}
        sales={[
          sale({
            id: "a",
            countdown: "Lot 17 of 180 · closing now",
            hammer: "£213k",
            actions: [{ label: "Open console", href: "/console" }],
          }),
          sale({ id: "b", title: "Watches" }),
          sale({ id: "c", title: "Art" }),
          sale({ id: "d", title: "Books" }),
        ]}
      />,
    );
    const region = screen.getByRole("region", { name: "Live now" });
    expect(within(region).getAllByRole("listitem")).toHaveLength(3);
    expect(within(region).queryByText("Books")).toBeNull();
    expect(within(region).getByText("Lot 17 of 180 · closing now")).toBeInTheDocument();
    expect(within(region).getByText("£213k")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Open console" })).toHaveAttribute(
      "href",
      "/console",
    );
  });

  it("leaves out the hammer and the actions when they are not given", () => {
    render(<LiveSaleBanner sales={[sale()]} Link={PlainLink} />);
    expect(screen.queryByText("Hammer so far")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("pulses its dot every two seconds through the pulse token, and the pulse is the kit's reduced-motion-aware one", () => {
    const { container } = render(<LiveSaleBanner sales={[sale()]} Link={PlainLink} />);
    const dot = container.querySelector("[data-live-dot]");
    expect(dot).toHaveClass("lax-live-dot-pulse");
    expect(dot?.className).toContain("[--lax-motion-pulse:2s]");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <LiveSaleBanner
        Link={PlainLink}
        sales={[sale({ hammer: "£213k", actions: [{ label: "Open console", href: "/c" }] })]}
      />,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
