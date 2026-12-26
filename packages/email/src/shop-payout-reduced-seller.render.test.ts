import { describe, expect, it } from "vitest";
import { emailProductFor } from "./email-product.js";
import { renderEmail } from "./render.js";
import type { TemplateVarsByName } from "./types.js";

const vars: TemplateVarsByName["shop-payout-reduced-seller"] = {
  artworkTitle: "Harbour Print",
  editionLabel: "Edition 12",
  refundedPence: 6_000,
  payoutNowPence: 34_000,
  payableOn: "Fri 18 Dec",
  payoutUrl: "https://account.lax.example/account/selling/payouts#payout-3f9a12c0",
};

describe("shop-payout-reduced-seller", () => {
  it("names the print in the subject and says what the payout is now", async () => {
    const { subject, text, html } = await renderEmail("shop-payout-reduced-seller", vars);
    expect(subject).toBe("Your payout for Harbour Print · Edition 12 has changed");
    expect(text).toContain(
      "The buyer was refunded £60.00 for this print, so your payout is now £340.00. You'll be paid on or after Fri 18 Dec. See the details in lax account.",
    );
    expect(text).toContain("View payout");
    expect(html).toContain(vars.payoutUrl);
  });

  it("leaves out the date when it is not known", async () => {
    const { text } = await renderEmail("shop-payout-reduced-seller", { ...vars, payableOn: null });
    expect(text).toContain("so your payout is now £340.00. See the details in lax account.");
    expect(text).not.toContain("You'll be paid");
  });

  it("says no payout will be made when the refund takes all of it", async () => {
    const { text } = await renderEmail("shop-payout-reduced-seller", {
      ...vars,
      refundedPence: 40_000,
      payoutNowPence: 0,
    });
    expect(text).toContain(
      "The buyer was refunded £400.00 for this print, so no payout will be made for it.",
    );
    expect(text).not.toContain("You'll be paid");
  });

  it("is lax shop mail", () => {
    expect(emailProductFor("shop-payout-reduced-seller", vars)).toBe("shop");
  });

  it("matches the snapshot", async () => {
    const { text } = await renderEmail("shop-payout-reduced-seller", vars);
    // The copyright year varies with the date.
    expect(text.replace(/© \d{4}/, "© <year>")).toMatchSnapshot();
  });
});
