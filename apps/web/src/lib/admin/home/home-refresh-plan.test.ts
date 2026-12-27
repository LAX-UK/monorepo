import { describe, expect, it } from "vitest";
import {
  HOME_FOCUS_MIN_GAP_MS,
  HOME_REFRESH_EVERY_MS,
  refreshDueOnFocus,
  refreshDueOnTick,
} from "./home-refresh-plan";
import { HOME_BLOCK_IDS } from "./home-registry";

describe("Home refresh plan", () => {
  it("gives the live strip and the work a minute, the KPIs and charts five", () => {
    expect(HOME_REFRESH_EVERY_MS.liveStrip).toBe(60_000);
    expect(HOME_REFRESH_EVERY_MS.kpiBand).toBe(300_000);
    expect(HOME_REFRESH_EVERY_MS.chartsRow).toBe(300_000);
    expect(HOME_REFRESH_EVERY_MS.sales).toBe(60_000);
  });

  it("covers every block, so none is left stale", () => {
    expect(Object.keys(HOME_REFRESH_EVERY_MS).sort()).toEqual([...HOME_BLOCK_IDS].sort());
  });

  it("is due on a tick once the cadence has passed", () => {
    expect(refreshDueOnTick(60_000, 0, 59_999)).toBe(false);
    expect(refreshDueOnTick(60_000, 0, 60_000)).toBe(true);
  });

  it("refreshes on focus only once the figures are a moment old", () => {
    expect(refreshDueOnFocus(0, HOME_FOCUS_MIN_GAP_MS - 1)).toBe(false);
    expect(refreshDueOnFocus(0, HOME_FOCUS_MIN_GAP_MS)).toBe(true);
  });
});
