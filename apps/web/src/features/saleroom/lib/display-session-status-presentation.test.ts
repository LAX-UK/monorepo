import { describe, expect, it } from "vitest";
import {
  displayBidRowClassName,
  displayLeadingBidRowClassName,
  displaySessionStatusPresentation,
} from "./display-session-status-presentation";

describe("displaySessionStatusPresentation", () => {
  it("maps live session to success-token AV styling", () => {
    expect(displaySessionStatusPresentation("live")).toEqual({
      label: "Live",
      className: "bg-lax-success-bg text-lax-success-fg border-lax-success-dot/40",
    });
  });

  it("maps paused to warning-token AV styling", () => {
    expect(displaySessionStatusPresentation("paused").label).toBe("Paused");
    expect(displaySessionStatusPresentation("paused").className).toContain("lax-warning");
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

describe("display classes use lax tokens only", () => {
  const all = [
    ...(["live", "paused", "ended", "standby", "none", "pending"] as const).map(
      (s) => displaySessionStatusPresentation(s).className,
    ),
    displayLeadingBidRowClassName,
    displayBidRowClassName,
  ].join(" ");

  it("has no Tailwind palette, white or black colour classes", () => {
    expect(all).not.toMatch(/(?:bg|text|border)-(?:white|black|neutral|amber|emerald|red)\b/);
  });

  it("keeps the ended and standby pills identical to each other", () => {
    expect(displaySessionStatusPresentation("ended").className).toBe(
      displaySessionStatusPresentation("standby").className,
    );
  });
});
