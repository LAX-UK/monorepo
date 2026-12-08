import { readFileSync } from "node:fs";
import { legalEntityFor } from "@auction/branding";
import { describe, expect, it } from "vitest";
import { SITE_NAME, TRADING_NAME } from "./site-name.js";

describe("site name", () => {
  it("comes from the bid operating company", () => {
    expect(TRADING_NAME).toBe(legalEntityFor("bid").tradingName);
    expect(SITE_NAME).toBe(`LAX — ${legalEntityFor("bid").tradingName}`);
  });

  it("matches the static name in index.html", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toContain(SITE_NAME);
    expect(html).not.toMatch(/London Auction Exchange/i);
  });
});
