// @vitest-environment jsdom
import { legalEntityFor } from "@auction/branding";
import { beforeEach, describe, expect, it } from "vitest";
import { applyEventHubSeo, applyEventSeo } from "./apply-event-seo.js";

const tradingName = legalEntityFor("bid").tradingName;

function meta(attr: "name" | "property", key: string): string | null {
  return document.querySelector(`meta[${attr}="${key}"]`)?.getAttribute("content") ?? null;
}

describe("event SEO company name", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
  });

  it("uses the bid trading name for the generic event description and site name", () => {
    applyEventSeo();
    expect(meta("name", "description")).toContain(`LAX — ${tradingName}`);
    expect(meta("property", "og:site_name")).toBe(`LAX — ${tradingName}`);
  });

  it("uses the bid trading name on the hub", () => {
    applyEventHubSeo();
    expect(meta("name", "description")).toContain(`LAX — ${tradingName}`);
    expect(meta("property", "og:site_name")).toBe(`LAX — ${tradingName}`);
  });

  it("never uses the non-existent Exchange name", () => {
    applyEventSeo();
    applyEventHubSeo();
    expect(document.head.innerHTML).not.toMatch(/London Auction Exchange/i);
  });
});
