import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  MARKETING_COMPACT_FOOTER_LINK_CLASS,
  MarketingCompactFooter,
} from "./marketing-compact-footer.js";
import {
  MARKETING_FOOTER_LINK_CLASS,
  MARKETING_FOOTER_LIST_CLASS,
} from "./marketing-footer-link.js";
import { MarketingFooter } from "./marketing-footer.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

const links = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Help", href: "/help" },
];

describe("MARKETING_FOOTER_LINK_CLASS", () => {
  it("underlines on hover and keeps its colour", () => {
    expect(MARKETING_FOOTER_LINK_CLASS).toContain("hover:underline");
    expect(MARKETING_FOOTER_LINK_CLASS).not.toContain("hover:text-");
  });

  it("is a 44px row on touch screens, with a focus ring", () => {
    expect(MARKETING_FOOTER_LINK_CLASS).toContain("pointer-coarse:min-h-11");
    expect(MARKETING_FOOTER_LINK_CLASS).toContain("focus-visible:outline-2");
    expect(MARKETING_FOOTER_LIST_CLASS).toContain("pointer-coarse:gap-0");
  });

  it("draws MarketingFooter's own links", () => {
    render(
      <MarketingFooter
        logo={<span>logo</span>}
        columns={[{ id: "legal", title: "Legal", links }]}
        copyright="© LAX"
      />,
    );
    expect(screen.getByRole("link", { name: "Terms" })).toHaveClass(
      ...MARKETING_FOOTER_LINK_CLASS.split(" "),
    );
    expect(screen.getByRole("list")).toHaveClass(...MARKETING_FOOTER_LIST_CLASS.split(" "));
  });
});

describe("MarketingCompactFooter", () => {
  it("shows the copyright, then the legal and help links in their order", () => {
    render(<MarketingCompactFooter copyright="© 2026 London Auction Xchange LTD." links={links} />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("© 2026 London Auction Xchange LTD.")).toBeInTheDocument();
    const nav = within(footer).getByRole("navigation", { name: "Legal and help" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Privacy", "Terms", "Help"]);
    expect(within(nav).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/help");
  });

  it("draws each link as a 44px underlined row", () => {
    render(<MarketingCompactFooter copyright="© LAX" links={links} />);
    const privacy = screen.getByRole("link", { name: "Privacy" });
    expect(privacy).toHaveClass("min-h-11", "underline");
  });

  it("lets the product draw a link, such as a cookie settings button", () => {
    render(
      <MarketingCompactFooter
        copyright="© LAX"
        links={[...links, { label: "Cookie settings", href: "#cookie-settings" }]}
        renderLink={(link, className) =>
          link.href === "#cookie-settings" ? (
            <button type="button" className={className}>
              {link.label}
            </button>
          ) : (
            <a href={link.href} className={className}>
              {link.label}
            </a>
          )
        }
      />,
    );
    expect(screen.getByRole("button", { name: "Cookie settings" })).toHaveClass(
      ...MARKETING_COMPACT_FOOTER_LINK_CLASS.split(" "),
    );
  });

  it("leaves out the links' landmark when there are none", () => {
    render(<MarketingCompactFooter copyright="© LAX" links={[]} label="Legal" />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <div>
        <main>Page</main>
        <MarketingCompactFooter copyright="© LAX" links={links} />
      </div>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
