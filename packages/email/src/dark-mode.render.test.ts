/**
 * The designed dark version of emails: what the shared layout declares, and that nothing with a
 * colour of its own is left without dark styles. Contrast itself is checked in the render matrix.
 */
import { BRAND_COLORS, COLORS, EMAIL_DARK } from "@auction/branding";
import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";
import type { TemplateName, TemplateVarsByName } from "./types.js";

const URL = "https://lax.bid/x";
const security = { userName: "Ada", secureAccountUrl: URL, whenDisplay: "Thu 12 Nov, 04:49 GMT" };

/** One of each shared part, and every template that sets a text colour of its own. */
const EMAILS: Partial<{ [T in TemplateName]: TemplateVarsByName[T] }> = {
  "2fa-enabled": security,
  "account-deletion-held": {
    title: "Held",
    basis: "Your account is kept for now.",
    reasonsIntro: "Because:",
    reasons: ["A payment is open."],
    recheck: "We will check again.",
    resolution: "Pay to finish.",
    cancelDeletionUrl: URL,
  },
  "account-deletion-requested": {
    userName: "Ada",
    scheduledForDisplay: "Thu 12 Nov",
    cancelDeletionUrl: URL,
  } as never,
  "data-export-ready": { dataExportUrl: URL, expiresDisplay: "Thu 12 Nov", retentionDays: 7 },
  "bid-enquiry-reply": {
    reference: "E-1042",
    body: "See https://lax.bid/shipping",
    signatureName: "Grace",
    signatureTeam: "Client services",
    quotedText: "Do you ship?",
    quotedAt: "2026-11-12T04:49:00.000Z",
    privacyUrl: URL,
    replyTo: "reply@lax.bid",
  },
  "collection-can-book": {
    placeName: "lax gallery",
    address: "London",
    lots: ["Lot 12 · Lowland Storm"],
    lotIds: ["1"],
    bookUrl: URL,
    contactEmail: "collections@lax.bid",
  },
  "collection-storage-charges": {
    kind: "total",
    chargingOn: true,
    collectByLabel: "Tue 8 Dec",
    placeName: "lax gallery",
    address: "London",
    lots: ["Lot 12 · Lowland Storm"],
    lotTotals: ["£42.00 so far."],
    lotIds: ["1"],
    bookUrl: URL,
    storagePolicyUrl: URL,
    contactEmail: "collections@lax.bid",
  },
  "payment-invoice": {
    viewer: "payer",
    lot: { title: "Lot 12 · Lowland Storm", lines: [] },
    total: "£1,543.20",
    invoiceUrl: URL,
    billTo: { billToName: "Ada", addressLines: [], vatLine: null },
    addBillingAddressUrl: URL,
  } as never,
  "shop-order-receipt": {
    orderId: "1",
    orderReference: "LS-1",
    totalAmount: "£480.00",
    vatAmount: "£80.00",
    orderUrl: URL,
    lineSummary: "Tidal Forms",
    guest: false,
  },
  "source-of-funds-approved": { dashboardUrl: URL, supportContactEmail: "support@lax.bid" },
  "source-of-funds-buyer-notice": { supportContactEmail: "support@lax.bid" } as never,
  "source-of-funds-documents-requested": {
    documentTypes: ["Bank statement"],
    uploadUrl: URL,
    supportContactEmail: "support@lax.bid",
  },
  "source-of-funds-rejected": {
    dashboardUrl: URL,
    supportContactEmail: "support@lax.bid",
  } as never,
};

const NAMES = Object.keys(EMAILS) as TemplateName[];

async function html(name: TemplateName): Promise<string> {
  return (await renderEmail(name, EMAILS[name] as never)).html;
}

const count = (text: string, part: string) => text.split(part).length - 1;

/** Opening tags whose inline style sets a colour, less those the stylesheet reaches another way. */
function unstyledInDark(rendered: string): string[] {
  return (rendered.match(/<[a-z][^>]*>/g) ?? []).filter((tag) => {
    const style = /style="([^"]*)"/.exec(tag)?.[1] ?? "";
    const coloured = /(^|;)\s*(color|background-color|border[a-z-]*):[^;]*#[0-9a-f]{3,6}/i;
    if (!coloured.test(style) || /class="[^"]*lx-/.test(tag)) return false;
    // A link without a class takes the card's link colour.
    if (tag.startsWith("<a ")) return false;
    // The page cell React Email puts inside <body>.
    if (tag.startsWith("<td") && style.includes(`background-color:${COLORS.paper}`)) return false;
    // The gold rule is the same in both schemes.
    return !style.includes(`background-color:${COLORS.gold}`);
  });
}

describe("designed dark", () => {
  it.each(NAMES)("declares both schemes and one stylesheet in %s", async (name) => {
    const rendered = await html(name);
    expect(rendered).toContain('<meta content="light dark" name="color-scheme"/>');
    expect(rendered).toContain('<meta content="light dark" name="supported-color-schemes"/>');
    expect(count(rendered, "<style")).toBe(1);
    expect(rendered).toContain("@media (prefers-color-scheme:dark)");
    expect(rendered).toContain("[data-ogsc] .lx-fg");
    expect(rendered).toContain("[data-ogsb] .lx-card");
  });

  it.each(NAMES)("leaves no colour without a dark one in %s", async (name) => {
    expect(unstyledInDark(await html(name))).toEqual([]);
  });

  it.each(["2fa-enabled", "shop-order-receipt", "payment-invoice"] as const)(
    "swaps in the dark lockup, kept out of Outlook for Windows, in %s",
    async (name) => {
      const rendered = await html(name);
      expect(count(rendered, 'class="lx-logo-light"')).toBe(1);
      expect(count(rendered, 'class="lx-logo-dark"')).toBe(1);
      expect(rendered).toMatch(
        /<!--\[if !mso\]><!--><img[^>]*class="lx-logo-dark"[^>]*-email-dark\.png[^>]*><!--<!\[endif\]-->/,
      );
      expect(rendered).toMatch(/class="lx-logo-dark"[^>]*style="[^"]*display:none/);
      expect(rendered).not.toContain("lx-not-outlook");
    },
  );

  it("shows the accent of the product and category on dark", async () => {
    const bid = await html("payment-invoice");
    expect(bid).toContain(".lx-accent-fill{background-color:#a5b7e9 !important}");
    const shop = await html("shop-order-receipt");
    expect(shop).toContain(".lx-accent-fill{background-color:#d6a8d4 !important}");
    const account = await html("2fa-enabled");
    expect(account).toContain(".lx-accent-fill{background-color:#2dd4bf !important}");
  });

  it("makes the primary button paper with ink text", async () => {
    expect(await html("shop-order-receipt")).toContain(
      `[data-ogsb] .lx-button{background-color:${EMAIL_DARK.ctaBg} !important;border-color:${EMAIL_DARK.ctaBg} !important;color:${EMAIL_DARK.ctaOn} !important}`,
    );
  });

  it("keeps the light button inline", async () => {
    expect(await html("shop-order-receipt")).toContain(`background-color:${BRAND_COLORS.obsidian}`);
  });
});
