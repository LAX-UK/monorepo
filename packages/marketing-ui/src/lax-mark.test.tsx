import { BID_MARK, LAX_MARK, LAX_MARK_MIST } from "@auction/branding";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LaxMark } from "./lax-mark.js";

describe("LaxMark", () => {
  it("draws Bid's own mark, announced as LAX Bid", () => {
    render(<LaxMark mark="bid" />);
    const svg = screen.getByRole("img", { name: "LAX Bid" });
    expect(svg.getAttribute("viewBox")).toBe(BID_MARK.viewBox);
    expect(svg.querySelectorAll("path")).toHaveLength(BID_MARK.ink.length + BID_MARK.mist.length);
  });

  it("draws the plain mark for the other products", () => {
    render(<LaxMark mark="lax" />);
    expect(screen.getByRole("img", { name: "LAX" }).getAttribute("viewBox")).toBe(LAX_MARK.viewBox);
  });

  it("takes the text colour for its strokes and keeps the slash light grey", () => {
    const { container } = render(<LaxMark mark="bid" className="h-7 w-auto" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("fill")).toBe("currentColor");
    expect(svg?.getAttribute("class")).toContain("lax-lockup");
    expect(svg?.getAttribute("class")).toContain("h-7");
    const grey = container.querySelectorAll(`path[fill="${LAX_MARK_MIST}"]`);
    expect(grey).toHaveLength(BID_MARK.mist.length);
  });
});
