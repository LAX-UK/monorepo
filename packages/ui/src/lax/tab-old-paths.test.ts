import { describe, expect, it } from "vitest";
import * as tabNav from "./tab-nav.js";
import * as oldPanels from "./tab-panels.js";
import * as tabs from "./tabs.js";

describe("tabs and tab-nav file names", () => {
  it("tabs.tsx exports Tabs and tab-nav.tsx exports the tab bar family", () => {
    expect(typeof tabs.Tabs).toBe("function");
    expect(typeof tabNav.TabNav).toBe("function");
    expect(typeof tabNav.SegmentedControl).toBe("function");
  });

  it("the old tabs path still serves the tab bar family (deprecated)", () => {
    expect(tabs.TabNav).toBe(tabNav.TabNav);
    expect(tabs.OverflowTabs).toBe(tabNav.OverflowTabs);
    expect(tabs.SecondaryTabNav).toBe(tabNav.SecondaryTabNav);
    expect(tabs.SegmentedControl).toBe(tabNav.SegmentedControl);
    expect(tabs.SegmentedLinks).toBe(tabNav.SegmentedLinks);
    expect(tabs.Count).toBe(tabNav.Count);
  });

  it("the old tab-panels path still serves Tabs (deprecated)", () => {
    expect(oldPanels.Tabs).toBe(tabs.Tabs);
  });
});
