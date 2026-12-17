import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DotStatusPillTone } from "../components/ui/dot-status-pill.js";
import { dotToneToBadgeTone } from "../lib/status-presentation-bridge.js";
import { MappedStatusBadge, STATUS_BADGE_DEFAULT_SHAPE } from "./index.js";
import { DOT_PILL_STATUSES, dotPillStatus, presentDotPill } from "./status-presets.js";

const TONES = Object.keys(DOT_PILL_STATUSES) as DotStatusPillTone[];

describe("dot pill status preset", () => {
  it("covers every dot pill tone with the bridge's badge tone", () => {
    expect(TONES).toHaveLength(11);
    for (const tone of TONES) {
      expect(presentDotPill(tone).tone).toBe(dotToneToBadgeTone(tone));
    }
  });

  it("gives every tone a cue and a sentence-case label", () => {
    for (const tone of TONES) {
      const { label, shape } = presentDotPill(tone);
      expect(shape).toBeDefined();
      expect(label).toMatch(/^[A-Z][a-z ]+$/);
    }
  });

  it("keeps the live pulse on live only", () => {
    expect(presentDotPill("live")).toMatchObject({ tone: "live", shape: "dot", live: true });
    for (const tone of TONES.filter((t) => t !== "live")) {
      expect(presentDotPill(tone).live).toBeUndefined();
    }
  });

  it("separates pending and draft (ring) from in-progress (dot) from done (check)", () => {
    expect(presentDotPill("pending").shape).toBe("ring");
    expect(presentDotPill("info").shape).toBe("dot");
    expect(presentDotPill("sold").shape).toBe("check");
    expect(presentDotPill("critical").shape).toBe("alert");
    expect(STATUS_BADGE_DEFAULT_SHAPE.success).toBe("check");
  });

  it("still renders an unknown name, humanised and neutral", () => {
    expect(presentDotPill("on_hold")).toEqual({ label: "On hold", tone: "neutral" });
  });

  it("replaces the label and keeps the tone and cue", () => {
    expect(dotPillStatus("sold", "Sold at auction")).toEqual({
      ...DOT_PILL_STATUSES.sold,
      label: "Sold at auction",
    });
    expect(dotPillStatus("sold")).toBe(DOT_PILL_STATUSES.sold);
  });

  it("draws through MappedStatusBadge with the cue", () => {
    const { container } = render(<MappedStatusBadge status="live" present={presentDotPill} />);
    expect(container.textContent).toBe("Live");
    expect(container.querySelector("[data-shape=dot]")).not.toBeNull();
    const sold = render(<MappedStatusBadge status="sold" present={presentDotPill} />);
    expect(sold.container.querySelector("[data-shape=check]")).not.toBeNull();
  });
});
