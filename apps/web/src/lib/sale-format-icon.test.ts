import { createTokenContrast } from "@/test/css-token-contrast";
import { describe, expect, it } from "vitest";
import { SALE_FORMAT_ICON_TONE_CLASS } from "./sale-format-icon";

describe("sale-format icon chip", () => {
  it("is neutral, on Bid tokens, with no raw palette colours", () => {
    expect(SALE_FORMAT_ICON_TONE_CLASS).toBe("bg-surface-container text-on-surface-variant");
    expect(SALE_FORMAT_ICON_TONE_CLASS).not.toMatch(/amber|brand-\d/);
  });

  it("passes 4.5:1 in light and dark", () => {
    const contrast = createTokenContrast();
    // The amber chip it replaces measured under 3:1.
    for (const theme of ["light", "dark"] as const) {
      expect(contrast("on-surface-variant", "surface-container", theme)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});
