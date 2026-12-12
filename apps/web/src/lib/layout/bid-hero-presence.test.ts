import { bidRouteMayHaveHero } from "@/lib/layout/bid-hero-presence";
import { describe, expect, it } from "vitest";

describe("bidRouteMayHaveHero", () => {
  it("allows a cover photograph on Home and the selling pages", () => {
    for (const path of ["/", "/sell", "/sell/watches", "/sell/motor-cars"]) {
      expect(bidRouteMayHaveHero(path), path).toBe(true);
    }
  });

  it("keeps the header solid elsewhere, including routes that only start like /sell", () => {
    for (const path of ["/sales", "/results", "/selling/new", "/sellers"]) {
      expect(bidRouteMayHaveHero(path), path).toBe(false);
    }
  });
});
