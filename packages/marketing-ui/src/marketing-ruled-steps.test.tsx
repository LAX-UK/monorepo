import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingRuledSteps, ruledStepsColumns } from "./marketing-ruled-steps.js";

const STEPS = [
  { title: "Enquire", body: "Tell us which work interests you." },
  {
    title: "Reserve",
    body: "We hold it for you.",
    link: { label: "How holds work", href: "/holds" },
  },
  { title: "Collect", body: "Pick up or have it delivered." },
] as const;

describe("MarketingRuledSteps", () => {
  it("renders an ordered list with one item per step", () => {
    render(<MarketingRuledSteps steps={STEPS} aria-label="How it works" />);
    const list = screen.getByRole("list", { name: "How it works" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("hides the visual numeral from assistive technology", () => {
    render(<MarketingRuledSteps steps={STEPS} />);
    const numeral = screen.getByText("01");
    expect(numeral).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("03")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { name: "Enquire" })).toBeVisible();
  });

  it("uses the requested heading level", () => {
    render(<MarketingRuledSteps steps={STEPS} headingLevel={2} />);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
  });

  it("renders a link only for steps that have one", () => {
    render(<MarketingRuledSteps steps={STEPS} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "How holds work" })).toHaveAttribute("href", "/holds");
  });

  it("renders nothing without steps", () => {
    const { container } = render(<MarketingRuledSteps steps={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("picks the desktop column count from the step count", () => {
    expect([2, 3, 4, 5, 8].map(ruledStepsColumns)).toEqual([2, 3, 4, 4, 4]);
    expect(ruledStepsColumns(1)).toBe(2);
  });
});
