import { dotPillStatus } from "@auction/ui/lax/status-presets";
import { describe, expect, it } from "vitest";
import { type SubmissionHeaderBadge, slaBadgeLabel } from "./submission-header-badges";

describe("slaBadgeLabel", () => {
  it("says Over SLA once when the countdown already says it", () => {
    expect(slaBadgeLabel(true, "Over SLA")).toBe("Over SLA");
  });
  it("prefixes a running countdown that is over the SLA", () => {
    expect(slaBadgeLabel(true, "3h left")).toBe("Over SLA — 3h left");
  });
  it("labels an at-risk countdown", () => {
    expect(slaBadgeLabel(false, "2d left")).toBe("SLA at risk — 2d left");
  });
});

describe("header badge tones", () => {
  /** The colour the submission header drew for each badge tone before it read the preset. */
  const HEADER_TONE_BEFORE: Record<"critical" | "warning", string> = {
    critical: "danger",
    warning: "warning",
  };

  it.each(["critical", "warning"] as const)(
    "the dot-pill preset keeps the colour the header showed for %s",
    (tone) => {
      const badge: SubmissionHeaderBadge = { id: "sla", label: "SLA at risk — 2d left", tone };
      const presented = dotPillStatus(badge.tone, badge.label);
      expect(presented.label).toBe(badge.label);
      expect(presented.tone).toBe(HEADER_TONE_BEFORE[tone]);
    },
  );
});
