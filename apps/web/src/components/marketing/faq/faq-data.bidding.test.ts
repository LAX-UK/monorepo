import {
  SITE_BUYERS_PREMIUM_ABOVE_THRESHOLD,
  SITE_BUYERS_PREMIUM_STANDARD,
  SITE_BUYERS_PREMIUM_THRESHOLD,
} from "@/lib/brand";
import {
  STANDARD_BUYER_PREMIUM_BANDS,
  formatPremiumMoney,
  formatPremiumPercent,
} from "@auction/validators";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { faqItems } from "./faq-data";

function findFaq(id: string) {
  const item = faqItems.find((entry) => entry.id === id);
  if (!item) throw new Error(`FAQ item ${id} not found`);
  return item;
}

describe("faq bidding copy", () => {
  it("does not claim anti-snipe extends by 2 minutes", () => {
    const bidding = findFaq("how-bidding-works");
    expect(bidding.body).not.toMatch(/extends.*by 2 minutes/i);
    expect(bidding.body).toContain("30 seconds");
  });

  it("dedicated closing-extension FAQ explains per-lot rule without jargon", () => {
    const extensions = findFaq("lot-closing-extensions");
    expect(extensions.title).toMatch(/stay open/i);
    expect(extensions.body).toContain("final 2 minutes");
    expect(extensions.body).toContain("30 seconds");
    expect(extensions.body).toContain("that lot only");
    expect(extensions.body).not.toMatch(/snip/i);
  });

  it("states onsite sales have no web bidding", () => {
    const bidding = findFaq("how-bidding-works");
    expect(bidding.body).toContain("not through the website");
  });

  it("advance bids distinguish online max bids from onsite requests", () => {
    const advance = findFaq("advance-bids");
    expect(advance.body).toContain("auto-bid");
    expect(advance.body).toContain("absentee bid request");
    expect(advance.body).toContain("do not accept web bids");
  });

  it("verification FAQ does not require verification before every first step", () => {
    const verification = findFaq("verification-before-bidding");
    expect(verification.body).not.toMatch(/only verified users are permitted/i);
    expect(verification.body).toContain("not always completed before your first registration step");
  });
});

describe("faq buyer's premium copy", () => {
  it("says the premium exactly as clause 11 of the Conditions of Sale does", () => {
    const premium = findFaq("buyers-premium");
    expect(premium.body).toContain(
      "Unless stated otherwise, LAX Bid’s buyer’s premium is 15% on the hammer price up to £500,000 and 10% on any balance above £500,000.",
    );
    expect(premium.body).not.toMatch(/a flat|buyer’s premium of 15% is applied/i);
  });

  it("the published figures are the ones the premium is charged at", () => {
    const [first, second] = STANDARD_BUYER_PREMIUM_BANDS;
    expect(formatPremiumPercent(first?.rate ?? "")).toBe(SITE_BUYERS_PREMIUM_STANDARD);
    expect(formatPremiumMoney(second?.hammerThresholdMinor ?? 0)).toBe(
      SITE_BUYERS_PREMIUM_THRESHOLD,
    );
    expect(formatPremiumPercent(second?.rate ?? "")).toBe(SITE_BUYERS_PREMIUM_ABOVE_THRESHOLD);
  });

  it("explains the partner bidding label right after how bidding works", () => {
    const ids = faqItems.map((entry) => entry.id);
    expect(ids.indexOf("bidding-on-atg")).toBe(ids.indexOf("how-bidding-works") + 1);
    const item = findFaq("bidding-on-atg");
    expect(item.title).toBe('Why do some sales say "Bidding on ATG"?');
    expect(item.body).toBe(
      'Some lax bid sales take their bids on ATG, our partner auction platform. These sales carry a "Bidding on ATG \u2197" label. When you choose to bid, you go to auctions.lax.bid, our ATG bidding site, and sign in with your lax account. You don\'t need a new account. You register for the sale and place your bids there. Its terms and charges are shown on the sale page. After the sale closes, the results appear here on lax bid. All other sales take their bids here on lax bid, so they carry no label.',
    );
  });

  it("draws the answer as three paragraphs with the site's arrow, and keeps the plain text apart", () => {
    const item = findFaq("bidding-on-atg");
    const { container } = render(createElement("div", null, item.bodyNode));
    expect(container.querySelectorAll("p")).toHaveLength(3);
    const arrow = container.querySelector("p svg");
    expect(arrow?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).not.toContain("\u2197");
    expect(item.body).toContain("\u2197");
  });
});
