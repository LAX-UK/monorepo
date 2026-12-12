// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SellingStatus, type SellingStatusTone } from "./selling-parts";

afterEach(cleanup);

const TONES: SellingStatusTone[] = ["success", "info", "warning", "neutral", "danger", "accepted"];

describe("SellingStatus", () => {
  it.each(TONES)("draws the %s tone as the kit status badge, label and cue together", (tone) => {
    const { container } = render(<SellingStatus label="Paid" tone={tone} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.dataset.tone).toBe(tone);
    expect(badge.querySelector("[data-shape]")).not.toBeNull();
    expect(badge.textContent).toBe("Paid");
  });

  it("draws the cue it is given in place of the tone's default", () => {
    const { container } = render(<SellingStatus label="Sold" tone="neutral" shape="check" />);
    expect(container.querySelector("[data-shape]")?.getAttribute("data-shape")).toBe("check");
  });

  it("does not offer the live tone", () => {
    // @ts-expect-error Account never draws the pulsing live dot.
    const bad: SellingStatusTone = "live";
    expect(bad).toBe("live");
  });

  it("passes a layout class through", () => {
    const { container } = render(<SellingStatus label="Due" tone="info" className="self-start" />);
    expect((container.firstElementChild as HTMLElement).className).toContain("self-start");
  });
});
