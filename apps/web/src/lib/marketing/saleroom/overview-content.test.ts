import { describe, expect, it } from "vitest";
import { atgOverviewHasContent } from "./overview-content";

describe("atgOverviewHasContent", () => {
  it("is empty for a sale with no description, tags or terms", () => {
    expect(atgOverviewHasContent({ description: null, tags: [], terms: null })).toBe(false);
    expect(atgOverviewHasContent({ description: "  ", tags: [], terms: null })).toBe(false);
  });

  it("has content for a description, tags or terms", () => {
    expect(atgOverviewHasContent({ description: "Prints.", tags: [], terms: null })).toBe(true);
    expect(atgOverviewHasContent({ description: null, tags: ["Prints"], terms: null })).toBe(true);
    expect(atgOverviewHasContent({ description: null, tags: [], terms: "Terms" })).toBe(true);
  });
});
