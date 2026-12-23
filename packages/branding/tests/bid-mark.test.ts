import { describe, expect, it } from "vitest";
import { BID_MARK } from "../src/lockup/bid-mark.js";
import { LAX_MARK } from "../src/lockup/lax-mark.js";
import { laxLockup } from "../src/lockup/lockup.js";

describe("BID_MARK", () => {
  it("draws the same paths as the mark inside the compact Bid lockup", () => {
    const lockup = laxLockup("bid-compact");
    expect([...BID_MARK.ink]).toEqual(lockup.ink.map((path) => path.d));
    expect([...BID_MARK.mist]).toEqual(lockup.mist.map((path) => path.d));
  });

  it("is the plain mark's height from the same top, so both sit on one baseline", () => {
    expect(BID_MARK.height).toBe(LAX_MARK.height);
    expect(BID_MARK.viewBox.split(" ").slice(0, 2)).toEqual(
      LAX_MARK.viewBox.split(" ").slice(0, 2),
    );
  });

  it("is a different mark from the plain one", () => {
    expect([...BID_MARK.ink]).not.toEqual([...LAX_MARK.ink]);
  });

  it("frames the whole slash", () => {
    expect(BID_MARK.width).toBeGreaterThanOrEqual(604.33);
    expect(BID_MARK.viewBox).toBe(
      `0 ${LAX_MARK.viewBox.split(" ")[1]} ${BID_MARK.width} ${BID_MARK.height}`,
    );
  });
});
