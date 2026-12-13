import { bidRouteMayHaveHero } from "@/lib/layout/bid-hero-presence";
import { describe, expect, it } from "vitest";

describe("bidRouteMayHaveHero", () => {
  it("allows a cover photograph on Home, About, the selling pages and a department's page", () => {
    for (const path of [
      "/",
      "/about",
      "/sell",
      "/sell/watches",
      "/sell/motor-cars",
      "/sell/private-sales",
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
      "/buy",
      "/contact",
      "/faq",
      "/press",
      "/terms",
    ]) {
      expect(bidRouteMayHaveHero(path), path).toBe(false);
    }
  });
});
