import { describe, expect, it } from "vitest";
import { ESTIMATED_MORE_WIDTH, fitViewTabs } from "./tabs-fit.js";

describe("fitViewTabs", () => {
  it("shows every tab when they fit or nothing can be measured", () => {
    expect(fitViewTabs([50, 50, 50], 400, 0)).toEqual({ visible: [0, 1, 2], overflow: [] });
    expect(fitViewTabs([50, 50, 50], 0, 0)).toEqual({ visible: [0, 1, 2], overflow: [] });
  });

  it("moves the tabs that do not fit into overflow, keeping room for More", () => {
    // room = 200 - 76 - 2 = 122: two 52px tabs fit, the third does not.
    expect(fitViewTabs([50, 50, 50, 50], 200, 0)).toEqual({ visible: [0, 1], overflow: [2, 3] });
    expect(ESTIMATED_MORE_WIDTH).toBe(76);
  });

  it("keeps the active tab visible, in place of the last that fit", () => {
    const { visible, overflow } = fitViewTabs([50, 50, 50, 50], 200, 3);
    expect(visible).toEqual([0, 3]);
    expect(overflow).toEqual([1, 2]);
  });

  it("uses the measured More width and gap", () => {
    expect(fitViewTabs([50, 50, 50], 140, 0, 0, 40)).toEqual({ visible: [0, 1], overflow: [2] });
  });
});
