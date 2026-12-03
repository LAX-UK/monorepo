import { describe, expect, it } from "vitest";
import {
  dotToneToBadgeTone,
  presentationToDotStatus,
  statusBadgeVariantToDotTone,
} from "./status-presentation-bridge.js";

describe("statusBadgeVariantToDotTone", () => {
  it("maps all registry variants to dot tones", () => {
    expect(statusBadgeVariantToDotTone("live")).toBe("live");
    expect(statusBadgeVariantToDotTone("success")).toBe("success");
    expect(statusBadgeVariantToDotTone("info")).toBe("info");
    expect(statusBadgeVariantToDotTone("warning")).toBe("warning");
    expect(statusBadgeVariantToDotTone("danger")).toBe("critical");
    expect(statusBadgeVariantToDotTone("neutral")).toBe("neutral");
  });
});

describe("presentationToDotStatus", () => {
  it("bridges label and variant together", () => {
    expect(presentationToDotStatus({ label: "Live", variant: "live" })).toEqual({
      label: "Live",
      tone: "live",
    });
    expect(presentationToDotStatus({ label: "Cancelled", variant: "danger" })).toEqual({
      label: "Cancelled",
      tone: "critical",
    });
  });
});

describe("dotToneToBadgeTone", () => {
  it("maps every pill tone to a kit badge tone", () => {
    expect(dotToneToBadgeTone("live")).toBe("live");
    expect(dotToneToBadgeTone("sold")).toBe("success");
    expect(dotToneToBadgeTone("success")).toBe("success");
    expect(dotToneToBadgeTone("warning")).toBe("warning");
    expect(dotToneToBadgeTone("critical")).toBe("danger");
    expect(dotToneToBadgeTone("neutral")).toBe("neutral");
    for (const tone of ["info", "public", "pending", "draft", "accent"] as const) {
      expect(dotToneToBadgeTone(tone)).toBe("info");
    }
  });
});
