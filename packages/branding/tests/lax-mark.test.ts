import { describe, expect, it } from "vitest";
import { LAX_MARK, LAX_MARK_INK, LAX_MARK_MIST } from "../src/lockup/lax-mark.js";
import { laxLockup, laxLockupColors } from "../src/lockup/lockup.js";

describe("LAX_MARK", () => {
  it("is the same mark as laxLockup('mark'), without the lockup table", () => {
    const lockup = laxLockup("mark");
    expect(LAX_MARK.viewBox).toBe(lockup.viewBox);
    expect(LAX_MARK.width).toBe(lockup.width);
    expect(LAX_MARK.height).toBe(lockup.height);
    expect([...LAX_MARK.ink]).toEqual(lockup.ink.map((path) => path.d));
    expect([...LAX_MARK.mist]).toEqual(lockup.mist.map((path) => path.d));
    expect(lockup.ink.every((path) => path.transform === undefined)).toBe(true);
  });

  it.each(["light", "dark"] as const)("has the mark's %s colours", (scheme) => {
    const colors = laxLockupColors("mark", scheme);
    expect(LAX_MARK_INK[scheme]).toBe(colors.ink);
    expect(LAX_MARK_MIST).toBe(colors.mist);
  });
});
