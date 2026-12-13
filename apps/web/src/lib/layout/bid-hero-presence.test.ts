import { bidRouteMayHaveHero } from "@/lib/layout/bid-hero-presence";
import { describe, expect, it } from "vitest";

describe("bidRouteMayHaveHero", () => {
  it("allows a cover photograph on Home, the selling pages and a department's page", () => {
    for (const path of [
      "/",
      "/sell",
      "/sell/watches",
      "/sell/motor-cars",
      "/departments/paintings",
    ]) {
      expect(bidRouteMayHaveHero(path), path).toBe(true);
    }
  });

  it("keeps the header solid elsewhere, including routes that only start like /sell", () => {
    for (const path of [
      "/sales",
      "/results",
      "/selling/new",
      "/sellers",
      "/search",
      "/departments",
    ]) {
      expect(bidRouteMayHaveHero(path), path).toBe(false);
    }
  });
});
