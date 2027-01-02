import { describe, expect, it } from "vitest";
import { faqItems } from "./faq-data";
import { watchingOnPartnerBody } from "./watching-on-partner-answer";

const SEEN =
  "Yes. Tap the heart on any lot in a sale on ATG and it appears in Watching with its estimate and, after the sale, its result.";
const BIDS =
  "Bids and closing times are on ATG, so we can't tell you if you are winning; check that on auctions.lax.bid.";
const EMAIL = "We email you once, on the morning lots start closing or the morning before.";

describe("faq: watching lots in partner sales", () => {
  it("promises no email while the closing email is switched off", () => {
    expect(watchingOnPartnerBody(false)).toBe(`${SEEN} ${BIDS}`);
  });

  it("says when the email comes once it is switched on", () => {
    expect(watchingOnPartnerBody(true)).toBe(`${SEEN} ${EMAIL} ${BIDS}`);
  });

  it("sits after the question about the partner bidding label, following the email's switch", () => {
    const ids = faqItems.map((entry) => entry.id);
    expect(ids.indexOf("watching-on-atg")).toBe(ids.indexOf("bidding-on-atg") + 1);
    const item = faqItems.find((entry) => entry.id === "watching-on-atg");
    expect(item?.title).toBe("Can I watch lots on ATG?");
    expect(item?.body).toBe(watchingOnPartnerBody());
  });
});
