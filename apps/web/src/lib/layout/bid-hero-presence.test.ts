import { describe, expect, it } from "vitest";
import { bidRouteMayHaveHero } from "./bid-hero-presence";

describe("bidRouteMayHaveHero", () => {
  it("allows a cover photograph on the home page, About and Private sales", () => {
    for (const path of ["/", "/about", "/sell/private-sales"]) {
      expect(bidRouteMayHaveHero(path)).toBe(true);
    }
  });

  it("keeps the header solid on pages that never lead with a photograph", () => {
    for (const path of ["/buy", "/contact", "/faq", "/press", "/terms", "/sell"]) {
      expect(bidRouteMayHaveHero(path)).toBe(false);
    }
  });
});
