import { COLORS, SUSPENSION_EFFECT_SENTENCE, emailLinkColor } from "@auction/branding";
import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

const accountExists = {
  userName: "Sam",
  signInUrl: "https://account.lax.bid/sign-in",
  resetPasswordUrl: "https://account.lax.bid/forgot-password",
};

/** A shop digest: its lot title and "more" link are drawn by components, not `TextLink`. */
const shopDigest = {
  product: "shop" as const,
  subject: "New editions",
  title: "New editions",
  dateLabel: "Thu 12 Nov",
  groups: [
    {
      heading: "Editions",
      total: 2,
      subgroups: [{ items: [{ title: "Tidal Forms", url: "https://shop.lax.art/editions/1" }] }],
      more: { label: "See all", url: "https://shop.lax.art/editions" },
    },
  ],
  reason: "You asked for edition alerts.",
  unsubscribeUrl: "https://shop.lax.art/alerts/stop",
  stopLabel: "Stop these alerts",
  listUnsubscribeUrl: "https://shop.lax.art/alerts/stop",
};

/** The inline colour of every underlined link: what light mode shows. */
function linkColours(html: string): string[] {
  const links = html.match(/<a [^>]*text-decoration(?:-line)?:underline[^>]*>/g) ?? [];
  return [...new Set(links.map((link) => /[;"]color:(#[0-9a-f]+)/i.exec(link)?.[1] ?? "none"))];
}

describe("email link colours", () => {
  it("links lax account mail in lax account's accent", async () => {
    const { html } = await renderEmail("account-exists", accountExists);
    expect(linkColours(html)).toEqual([emailLinkColor("account")]);
  });

  it("follows the product account mail is sent for", async () => {
    const { html } = await renderEmail("account-exists", { ...accountExists, product: "shop" });
    expect(linkColours(html)).toEqual([emailLinkColor("shop")]);
  });

  it("colours lot and digest links like every other link", async () => {
    const { html } = await renderEmail("alert-digest", shopDigest);
    expect(linkColours(html)).toEqual([emailLinkColor("shop")]);
  });

  it("sends the suspension notice as lax bid, which is what suspends", async () => {
    const { html, subject, text } = await renderEmail("account-suspended", {
      userName: "Sam",
      supportContactEmail: "support@lax.bid",
    });
    expect(subject).toBe("Your lax bid account has been suspended");
    // Suspension leaves the lax account open, so neither part may say sign-in is blocked.
    expect(text).toContain("Your lax bid account has been suspended.");
    expect(text.replace(/\s+/g, " ")).toContain(SUSPENSION_EFFECT_SENTENCE);
    expect(`${html}${text}`).not.toMatch(/sign in/i);
    expect(html).toContain('alt="lax bid"');
    expect(html).not.toContain('alt="lax account"');
    expect(html).not.toContain("lax account sends this email");
    expect(linkColours(html)).toEqual([COLORS.link]);
  });
});
