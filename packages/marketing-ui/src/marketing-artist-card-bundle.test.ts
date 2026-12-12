import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

/**
 * The artist card is drawn on the server inside the lax bid header, so every module it imports
 * that is a client component is sent to every page. The scroll-triggered reveal belongs to the
 * grid, which sits in its own file. This only checks the imports written in the source; the
 * "Route JS: base vs head" step in CI measures what is really sent and is the guard that counts.
 */
describe("the artist card's imports", () => {
  it("do not reach the motion code", () => {
    expect(source("./marketing-artist-card.tsx")).not.toMatch(/from "\.\/motion\//);
    expect(source("./header/marketing-mega-menu-artist-row.tsx")).not.toMatch(/motion\//);
  });

  it("leave the reveal to the grid", () => {
    expect(source("./marketing-artist-grid.tsx")).toMatch(/MarketingCardReveal/);
  });
});
