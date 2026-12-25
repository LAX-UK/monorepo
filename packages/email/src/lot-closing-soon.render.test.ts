import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

const base = {
  userName: "Sam",
  unsubscribeUrl: "https://lax.bid/unsubscribe?t=x",
  manageUrl: "https://lax.bid/settings/alerts",
};

const lot = {
  lotTitle: "Blue Horizon, oil on canvas",
  lotUrl: "https://lax.bid/lots/blue-horizon",
  imageUrl: "https://lax.bid/images/blue-horizon.jpg",
  currentBid: "£1,250",
  yourBid: "£1,250",
  standing: "leading" as const,
  closesAt: { official: "Thu 12 Nov, 18:00 GMT", local: "Fri 13 Nov, 05:00 in Sydney" },
};

const zoneNote = { city: "Sydney", changeUrl: "https://account.lax.bid/account/profile#time-zone" };

const second = {
  lotTitle: "Red chair, evening",
  lotUrl: "https://lax.bid/lots/red-chair",
  imageUrl: "https://lax.bid/images/red-chair.jpg",
  currentBid: "£300",
  standing: "not_bid" as const,
  closesAt: { official: "Thu 12 Nov, 18:02 GMT" },
};

/** The parts that vary with the environment and the date. */
const stable = (text: string) => text.replace(/^http\S+/, "<site>").replace(/© \d{4}/, "© <year>");

describe("lot-closing-soon, one lot", () => {
  it("says the person is leading, with the facts and the close", async () => {
    const r = await renderEmail("lot-closing-soon", { ...base, lots: [lot], zoneNote });
    expect(r.subject).toBe("Blue Horizon, oil on canvas closes in about an hour");
    expect(r.html).toContain("Closing soon");
    expect(r.html).toContain("You&#x27;re leading at £1,250. Closes Thu 12 Nov, 18:00 GMT.");
    expect(r.text).toContain(
      "You're the highest bidder at £1,250. Bidding closes in about an hour. A late bid can extend the close.",
    );
    expect(r.text).toContain("Your bid");
    expect(r.text).toContain("£1,250 (leading)");
    expect(r.text).toContain("Thu 12 Nov, 18:00 GMT");
    expect(r.text).toContain("Fri 13 Nov, 05:00 in Sydney");
    expect(r.text).toContain("Sydney time comes from your lax account.");
    expect(r.text).toContain("View lot");
    expect(r.html).toContain('alt="Blue Horizon, oil on canvas"');
    expect(r.html).toContain("https://lax.bid/unsubscribe?t=x");
    expect(r.text).toContain("Turn off closing soon emails");
    expect(r.text).toContain("Manage email preferences");
  });

  it("says outbid, with the current bid and a way to bid again", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [{ ...lot, standing: "outbid", currentBid: "£1,300" }],
    });
    expect(r.html).toContain("You&#x27;ve been outbid. The current bid is £1,300. Closes");
    expect(r.text).toContain(
      "You've been outbid. The current bid is £1,300. There's still time to bid again.",
    );
    expect(r.text).toContain("£1,250 (outbid)");
    expect(r.text).toContain("View lot and bid again");
  });

  it("leaves out Your bid when they have not bid", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [{ ...lot, standing: "not_bid", yourBid: null }],
    });
    expect(r.text).toContain("Bidding closes in about an hour. The current bid is £1,250.");
    expect(r.text).not.toContain("Your bid");
    expect(r.text).not.toContain("Sydney time");
  });

  it("says so when nobody has bid, and works without a picture or a name", async () => {
    const r = await renderEmail("lot-closing-soon", {
      unsubscribeUrl: base.unsubscribeUrl,
      lots: [{ ...lot, standing: "not_bid", yourBid: null, currentBid: null, imageUrl: null }],
    });
    expect(r.text).toContain("Hi there,");
    expect(r.text).toContain("Nobody has bid yet. Bidding closes in about an hour.");
    expect(r.html).not.toContain("blue-horizon.jpg");
  });

  it("cuts a long lot title at 60 characters in the subject", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [{ ...lot, lotTitle: "A".repeat(80) }],
    });
    expect(r.subject).toBe(`${"A".repeat(59)}… closes in about an hour`);
    // The heading is cut too (the picture's alt text keeps the full title, as the design asks).
    expect(r.html).toMatch(new RegExp(`<h1[^>]*>${"A".repeat(59)}…</h1>`));
    expect(r.text).toContain(`${"A".repeat(59)}…`);
    expect(r.text).not.toContain("A".repeat(60));
  });

  it("escapes markup in a lot title in the HTML and shows it as typed in the text", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [{ ...lot, lotTitle: "Fish <b>& chips" }],
    });
    expect(r.html).toContain("Fish &lt;b&gt;&amp; chips");
    expect(r.html).not.toContain("<b>&");
    expect(r.text.toLowerCase()).toContain("fish <b>& chips");
  });

  it("puts the picture before the greeting and mentions a late bid for every standing", async () => {
    for (const standing of ["leading", "outbid", "not_bid"] as const) {
      const r = await renderEmail("lot-closing-soon", {
        ...base,
        lots: [{ ...lot, standing }],
      });
      const picture = r.html.indexOf('alt="Blue Horizon, oil on canvas"');
      expect(picture).toBeGreaterThan(-1);
      expect(picture).toBeLessThan(r.html.indexOf("Hi <!-- -->Sam"));
      expect(r.text).toContain("A late bid can extend the close.");
    }
  });
});

describe("lot-closing-soon, several lots", () => {
  it("lists each lot with its standing and close, and opens the first", async () => {
    const r = await renderEmail("lot-closing-soon", { ...base, lots: [lot, second], zoneNote });
    expect(r.subject).toBe("2 lots you follow close within the hour");
    expect(r.html).toContain("2 lots close within the hour");
    expect(r.html).toContain("Closing first: Blue Horizon, oil on canvas.");
    expect(r.text).toContain("Blue Horizon, oil on canvas");
    expect(r.text).toContain("Red chair, evening");
    expect(r.text).toContain("Current bid £300 · Not bid yet");
    expect(r.text).toContain("Current bid £1,250 · Leading");
    expect(r.text).toContain("Thu 12 Nov, 18:02 GMT");
    expect(r.text).toContain("View lots");
    expect(r.html).toContain("You get this because you bid on, or watch, these lots.");
    expect(r.html).not.toContain("View lot and bid again");
  });

  it("drops the standing when a row has no bids", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [lot, { ...second, currentBid: null }],
    });
    expect(r.text).toContain("No bids yet");
    expect(r.text).not.toContain("No bids yet · ");
  });

  it("counts the lots left out of the list", async () => {
    const r = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [lot, second],
      moreCount: 3,
    });
    expect(r.subject).toBe("5 lots you follow close within the hour");
    expect(r.text).toContain("and 3 more");
  });

  it("matches the snapshot", async () => {
    const single = await renderEmail("lot-closing-soon", { ...base, lots: [lot], zoneNote });
    const list = await renderEmail("lot-closing-soon", {
      ...base,
      lots: [lot, second],
      moreCount: 2,
      zoneNote,
    });
    expect({
      single: { subject: single.subject, text: stable(single.text) },
      list: { subject: list.subject, text: stable(list.text) },
    }).toMatchSnapshot();
  });
});
