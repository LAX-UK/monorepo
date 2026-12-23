import { MarketingDetailAccordion } from "@auction/marketing-ui/marketing-detail-accordion";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeRoleGuide } from "./organisation-home/home-role-guide";
import { SaleroomOverviewTerms } from "./sections/saleroom/saleroom-overview-terms";

/*
 * Callers moved onto the kit Disclosure must look the same at rest. The kit's summary is
 * `font-lax ... font-medium` and its panel `font-lax ...`; a caller that used to inherit the page
 * font or a normal weight has to say so. These pin the merged (tailwind-merge) classes.
 */
const INHERIT = "font-[family-name:inherit]";

function classes(el: Element | null | undefined) {
  return (el?.getAttribute("class") ?? "").split(/\s+/);
}

describe("disclosure callers keep their type at rest", () => {
  it("home role guide: page font, normal weight, muted 14px", () => {
    const { container } = render(<HomeRoleGuide question="What is my role?" explanation="Text." />);
    const summary = classes(container.querySelector("summary"));
    const panel = classes(container.querySelector('[data-slot="disclosure-panel"]'));
    expect(summary).toEqual(
      expect.arrayContaining([INHERIT, "font-normal", "py-0", "text-lax-muted"]),
    );
    expect(summary).not.toContain("font-lax");
    expect(summary).not.toContain("font-medium");
    expect(summary).not.toContain("text-lax-fg");
    expect(summary).toContain("text-lax-14");
    expect(panel).toContain(INHERIT);
    expect(panel).not.toContain("font-lax");
  });

  it("saleroom terms: page font, semibold 18px, body 16px", () => {
    const { container } = render(
      <SaleroomOverviewTerms overview={{ terms: "Terms body" } as never} />,
    );
    const summary = classes(container.querySelector("summary"));
    const panel = classes(container.querySelector('[data-slot="disclosure-panel"]'));
    expect(summary).toEqual(
      expect.arrayContaining([
        INHERIT,
        "font-semibold",
        "text-lg",
        "text-on-surface",
        "py-0",
        "gap-0",
      ]),
    );
    expect(summary).not.toContain("font-lax");
    expect(summary).not.toContain("font-medium");
    expect(summary).not.toContain("text-lax-14");
    expect(panel).toEqual(
      expect.arrayContaining([INHERIT, "text-base", "leading-6", "text-on-surface", "pb-0"]),
    );
    expect(panel).not.toContain("font-lax");
    expect(panel).not.toContain("text-lax-muted");
    expect(panel).not.toContain("text-lax-14");
  });

  it("marketing detail accordion: label font semibold 14px, panel keeps the page font", () => {
    const { container } = render(
      <MarketingDetailAccordion items={[{ id: "a", title: "Title", content: "Body" }]} />,
    );
    const summary = classes(container.querySelector("summary"));
    const panel = classes(container.querySelector('[data-slot="disclosure-panel"]'));
    expect(summary).toEqual(
      expect.arrayContaining(["font-label", "font-semibold", "text-sm", "text-on-surface"]),
    );
    expect(summary).not.toContain("font-lax");
    expect(summary).not.toContain("font-medium");
    expect(panel).toEqual(
      expect.arrayContaining([INHERIT, "pb-8", "text-sm", "leading-7", "text-on-surface-variant"]),
    );
    expect(panel).not.toContain("font-lax");
  });
});
