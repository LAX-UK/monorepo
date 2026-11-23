import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveDot } from "./live-dot.js";

describe("LiveDot", () => {
  it("holds still unless asked to pulse", () => {
    const { container } = render(<LiveDot />);
    expect(container.firstElementChild).not.toHaveClass("lax-live-dot-pulse");
  });

  it("pulses with the kit's one live-dot pulse, keeping the caller's classes", () => {
    const { container } = render(<LiveDot pulse className="h-2 w-2" />);
    const dot = container.firstElementChild;
    expect(dot).toHaveClass("lax-live-dot-pulse");
    expect(dot).toHaveClass("h-2");
    expect(dot).toHaveAttribute("aria-hidden", "true");
  });
});
