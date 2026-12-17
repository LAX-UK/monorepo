import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BusyMark } from "./busy-mark.js";

describe("BusyMark", () => {
  it("is decorative and not focusable", () => {
    const { container } = render(<BusyMark />);
    const mark = container.querySelector("svg");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("focusable", "false");
  });

  it("turns, but stays drawn and still under reduced motion", () => {
    const { container } = render(<BusyMark />);
    const cls = container.querySelector("svg")?.getAttribute("class") ?? "";
    expect(cls).toContain("animate-spin");
    expect(cls).toContain("motion-reduce:animate-none");
    expect(cls).not.toContain("motion-reduce:hidden");
  });

  it("takes a class from the caller", () => {
    const { container } = render(<BusyMark className="size-3" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("size-3");
  });
});
