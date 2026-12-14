import { describe, expect, it } from "vitest";
import { pageTitleFit, titleLineCount } from "./page-title-fit.js";

describe("titleLineCount", () => {
  it("counts a short title as one line", () => {
    expect(titleLineCount("Private sales", 26)).toBe(1);
  });

  it("wraps at word boundaries", () => {
    expect(titleLineCount("Sell with LAX Bid today", 17)).toBe(2);
  });

  it("splits a word longer than a line", () => {
    expect(titleLineCount("Supercalifragilisticexpialidocious", 17)).toBe(2);
  });

  it("counts nothing for an empty title", () => {
    expect(titleLineCount("   ", 26)).toBe(0);
  });
});

describe("pageTitleFit", () => {
  it("fits the current page titles everywhere", () => {
    for (const title of ["Sell with LAX Bid", "About LAX Bid", "Private sales"]) {
      expect(pageTitleFit(title).tooLong).toEqual([]);
    }
  });

  it("flags a title past two lines on desktop and three on a phone", () => {
    const fit = pageTitleFit(
      "Selling your collection privately with a specialist who knows it well",
    );
    expect(fit.lines.desktop).toBeGreaterThan(2);
    expect(fit.lines.phone).toBeGreaterThan(3);
    expect(fit.tooLong).toEqual(["desktop", "phone"]);
  });

  it("flags only the phone when the title fits two lines on desktop but not three on a phone", () => {
    const fit = pageTitleFit("Selling a collection with a specialist who cares");
    expect(fit.lines.desktop).toBe(2);
    expect(fit.tooLong).toEqual(["phone"]);
  });
});
