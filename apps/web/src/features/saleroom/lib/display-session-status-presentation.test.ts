import { describe, expect, it } from "vitest";
import {
  displayBidRowClassName,
  displayLeadingBidRowClassName,
  displaySessionStatusPresentation,
} from "./display-session-status-presentation";

describe("displaySessionStatusPresentation", () => {
  it("maps live session to the display scheme's good colours", () => {
    expect(displaySessionStatusPresentation("live")).toEqual({
      label: "Live",
      className: "bg-lax-display-good-bg text-lax-display-good-fg border-lax-display-good-line",
    });
  });

  it("maps paused to the display scheme's warn colours", () => {
    expect(displaySessionStatusPresentation("paused").label).toBe("Paused");
    expect(displaySessionStatusPresentation("paused").className).toContain("lax-display-warn");
  });

  it("maps pending to standby AV styling", () => {
    expect(displaySessionStatusPresentation("pending").label).toBe("Standby");
  });
});

describe("display bid feed row classes", () => {
  it("includes reduced-motion guards", () => {
    expect(displayLeadingBidRowClassName).toContain("motion-reduce:animate-none");
    expect(displayBidRowClassName).toContain("motion-reduce:animate-none");
  });
});
