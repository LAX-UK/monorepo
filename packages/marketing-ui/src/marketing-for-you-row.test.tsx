import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  FOR_YOU_MEASURED_HEIGHTS,
  FOR_YOU_RESERVED_HEIGHT,
  MarketingForYouRow,
  forYouHeading,
  forYouSubtitle,
} from "./marketing-for-you-row.js";

/** Evaluates one `min-h-[...]` CSS length (px, vw, calc, min, max) at a viewport width. */
function reservedAt(width: number): number {
  const prefix = width >= 1280 ? "xl:" : width >= 768 ? "md:" : "";
  const token = FOR_YOU_RESERVED_HEIGHT.split(" ").find((t) =>
    prefix ? t.startsWith(`${prefix}min-h-[`) : t.startsWith("min-h-["),
  );
  if (!token) throw new Error(`no reserved height for ${width}px`);
  const css = token.slice(token.indexOf("[") + 1, -1);
  const js = css
    .replace(/calc\(/g, "(")
    .replace(/(\d+(?:\.\d+)?)vw/g, (_, n) => `(${n}*${width}/100)`)
    .replace(/(\d+(?:\.\d+)?)px/g, "$1")
    .replace(/\bmax\(/g, "Math.max(")
    .replace(/\bmin\(/g, "Math.min(");
  return Function(`return (${js})`)() as number;
}

describe("FOR_YOU_RESERVED_HEIGHT", () => {
  it("is set for the phone, three-column and four-column ranges", () => {
    expect(FOR_YOU_RESERVED_HEIGHT.split(" ")).toHaveLength(3);
    expect(FOR_YOU_RESERVED_HEIGHT).toMatch(/(^| )min-h-\[/);
    expect(FOR_YOU_RESERVED_HEIGHT).toContain(" md:min-h-[");
    expect(FOR_YOU_RESERVED_HEIGHT).toContain(" xl:min-h-[");
  });

  it("matches the measured filled row at 320, 375, 768 and 1440 within 10px", () => {
    for (const width of [320, 375, 768, 1440]) {
      const measured = FOR_YOU_MEASURED_HEIGHTS[width] as number;
      expect(Math.abs(reservedAt(width) - measured)).toBeLessThanOrEqual(10);
    }
  });

  it("stays within 60px of every measured width, so the page below does not jump", () => {
    for (const [width, measured] of Object.entries(FOR_YOU_MEASURED_HEIGHTS)) {
      const reserved = reservedAt(Number(width));
      expect(Math.abs(reserved - measured), `${width}px`).toBeLessThanOrEqual(60);
    }
  });
});

describe("MarketingForYouRow", () => {
  it("says From <department>, Because you chose <department>, and links Change interests", () => {
    render(
      <MarketingForYouRow department="Paintings" changeInterestsHref="/settings#interests">
        <p>cards</p>
      </MarketingForYouRow>,
    );
    expect(screen.getByRole("heading", { name: "From Paintings" })).toBeInTheDocument();
    expect(screen.getByText("Because you chose Paintings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Change interests/ })).toHaveAttribute(
      "href",
      "/settings#interests",
    );
    expect(screen.getByText("cards")).toBeInTheDocument();
  });

  it("names the region by its heading", () => {
    render(
      <MarketingForYouRow department="Watches" changeInterestsHref="/x">
        <p>c</p>
      </MarketingForYouRow>,
    );
    expect(screen.getByRole("region", { name: "From Watches" })).toBeInTheDocument();
  });

  it("builds the copy from one place", () => {
    expect(forYouHeading("Prints")).toBe("From Prints");
    expect(forYouSubtitle("Prints")).toBe("Because you chose Prints");
  });

  it("stacks Change interests under the heading below 375px and lets the heading wrap", () => {
    const { container } = render(
      <MarketingForYouRow department="Contemporary" changeInterestsHref="/x">
        <p>c</p>
      </MarketingForYouRow>,
    );
    const row = screen.getByRole("heading", { name: "From Contemporary" }).parentElement
      ?.parentElement;
    expect(row?.className).toContain("flex-col");
    expect(row?.className).toContain("min-[375px]:flex-row");
    expect(screen.getByRole("heading").parentElement?.className).toContain(
      "[overflow-wrap:anywhere]",
    );
    expect(container).toBeTruthy();
  });
});
