import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

const lot = {
  lotTitle: "Harbour at Dusk",
  lotNumber: 12,
  lotUrl: "https://lax.bid/lots/harbour-at-dusk",
  imageUrl: "https://lax.bid/images/harbour.jpg",
  priceLine: "Estimate £2,000 to £3,000",
};

const base = {
  userName: "Sam",
  saleTitle: "Winter paintings",
  saleUrl: "https://lax.bid/sales/winter-paintings",
  partnerSaleUrl: "https://auctions.lax.bid/auctions/1/a",
  closingDay: "today" as const,
  ukTime: "19:00",
  lots: [lot],
  unsubscribeUrl: "https://lax.bid/unsubscribe?t=x",
  manageUrl: "https://lax.bid/settings#alerts",
};

describe("partner-closing-today", () => {
  it("names the one lot in the subject and says when closing starts", async () => {
    const r = await renderEmail("partner-closing-today", base);
    expect(r.subject).toBe("Harbour at Dusk starts closing today on ATG");
    expect(r.html).toContain("Winter paintings: lots close one by one from 19:00 UK time.");
    expect(r.html).toContain("Closing starts today");
    expect(r.text).toContain(
      "Bidding for Winter paintings runs on ATG, our partner auction platform.",
    );
    expect(r.text).toContain("a late bid can extend a lot by a few minutes");
    expect(r.text).toContain("Lot 12");
    expect(r.text).toContain("Estimate £2,000 to £3,000");
    expect(r.text).toContain("Watch the closing on ATG");
    expect(r.html).toContain('href="https://auctions.lax.bid/auctions/1/a"');
    expect(r.text).toContain("You'll go to auctions.lax.bid, our ATG bidding site.");
    expect(r.text).toContain("you watch lots in this sale and Lot closing soon emails are on");
    expect(r.html).toContain("https://lax.bid/unsubscribe?t=x");
    expect(r.text).toContain("Turn off Lot closing soon emails");
    expect(r.text).not.toContain("Sign in with your");
    expect(r.text).not.toContain("Lots start closing");
    expect(r.text).not.toContain("more in this sale");
  });

  it("says tomorrow everywhere when it goes the day before", async () => {
    const vars = { ...base, closingDay: "tomorrow" as const, ukTime: "08:30" };
    const one = await renderEmail("partner-closing-today", vars);
    expect(one.subject).toBe("Harbour at Dusk starts closing tomorrow on ATG");
    expect(one.html).toContain(
      "Winter paintings: lots close one by one from 08:30 UK time tomorrow.",
    );
    expect(one.html).toContain("Closing starts tomorrow");
    expect(one.text).toContain("from 08:30 UK time tomorrow, and a late bid");
    expect(`${one.subject}${one.html}${one.text}`.toLowerCase()).not.toContain("today");

    const several = await renderEmail("partner-closing-today", {
      ...vars,
      lots: [lot, { ...lot, lotNumber: 13, lotUrl: "https://lax.bid/lots/b" }],
    });
    expect(several.subject).toBe("2 lots you watch start closing tomorrow on ATG");
  });

  it("counts several lots and links the rest to the sale page", async () => {
    const r = await renderEmail("partner-closing-today", {
      ...base,
      lots: [lot, { ...lot, lotNumber: 13, lotUrl: "https://lax.bid/lots/b", imageUrl: null }],
      moreCount: 3,
    });
    expect(r.subject).toBe("5 lots you watch start closing today on ATG");
    expect(r.text).toContain("and 3 more in this sale");
    expect(r.html).toContain('href="https://lax.bid/sales/winter-paintings"');
  });

  it("shows the recipient's own time and the sign-in line when given", async () => {
    const r = await renderEmail("partner-closing-today", {
      ...base,
      closesFrom: { official: "Tue 19 Jan, 19:00 GMT", local: "Wed 20 Jan, 06:00 in Sydney" },
      zoneNote: { city: "Sydney", changeUrl: "https://account.lax.bid/x" },
      signInWithAccount: true,
    });
    expect(r.text).toContain("Wed 20 Jan, 06:00 in Sydney");
    expect(r.text).toContain("Sydney time comes from your lax account.");
    expect(r.text).toContain("Sign in with your lax account; no new account needed.");
  });

  it("cuts a long lot title in the subject", async () => {
    const r = await renderEmail("partner-closing-today", {
      ...base,
      lots: [{ ...lot, lotTitle: "A".repeat(80) }],
    });
    expect(r.subject).toBe(`${"A".repeat(59)}… starts closing today on ATG`);
  });
});
