import { describe, expect, it } from "vitest";
import { bidRouteMayHaveHero } from "./bid-hero-presence";

describe("bidRouteMayHaveHero", () => {
  it("allows the home page and a department's page", () => {
    expect(bidRouteMayHaveHero("/")).toBe(true);
    expect(bidRouteMayHaveHero("/departments/paintings")).toBe(true);
  });

  it("keeps the header solid elsewhere", () => {
    expect(bidRouteMayHaveHero("/search")).toBe(false);
    expect(bidRouteMayHaveHero("/departments")).toBe(false);
    expect(bidRouteMayHaveHero("/sell")).toBe(false);
  });
});
