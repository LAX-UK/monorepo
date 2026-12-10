import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LaxStaffPlatformsClaim } from "@auction/identity-contracts";
import type { LaxAccountConfig } from "../config";

/**
 * Settings that Bid's API still owns. lax account only reads products through the read-only
 * portfolio scope and never writes to them, so it links to Bid's screens instead of editing this
 * data itself. Name and sessions are not here: the issuer owns them and Account edits them
 * directly.
 */
export type BidSettingsLinksVm = {
  notifications: string;
};

/**
 * Account sign-in runs on lax.bid (auth.lax.bid, account.lax.bid), so Bid's published support
 * and policy pages are the ones that cover the lax account.
 */
export type SupportLinksVm = {
  helpCentre: string;
  contact: string;
  terms: string;
  privacyPolicy: string;
  /** The index of every policy. */
  legalIndex: string;
  cookies: string;
};

export type AccountLinksVm = {
  manageTwoStep: string;
  /** The hosted page that emails a reset link, for people who do not know their password. */
  forgotPassword: string;
  verifyEmail: string;
  bidSettings: BidSettingsLinksVm | null;
  support: SupportLinksVm | null;
};

export function buildAccountLinks(
  config: Pick<LaxAccountConfig, "oidcIssuer" | "oidcClientId" | "bidPublicUrl">,
  account: { email?: string | null } = {},
): AccountLinksVm {
  const hosted = (path: string, query: Record<string, string> = {}) => {
    const url = new URL(path, config.oidcIssuer);
    url.searchParams.set("client_id", config.oidcClientId);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return url.toString();
  };
  const bidUrl = config.bidPublicUrl;
  const bid = (path: string) => new URL(path, bidUrl).toString();
  return {
    manageTwoStep: hosted("/two-factor/manage"),
    forgotPassword: hosted("/forgot-password"),
    verifyEmail: hosted("/resend-verification", account.email ? { email: account.email } : {}),
    bidSettings: bidUrl
      ? {
          notifications: bid("/settings/notifications"),
        }
      : null,
    support: bidUrl
      ? {
          helpCentre: bid("/faq"),
          contact: bid("/contact"),
          terms: bid("/terms"),
          privacyPolicy: bid("/privacy"),
          legalIndex: bid("/legal"),
          cookies: bid("/cookies"),
        }
      : null,
  };
}

/** The contact form, and the same form with the data-copy topic chosen (Request a full copy). */
export function buildDataExportContactLinks(links: Pick<AccountLinksVm, "support">): {
  contact: string | null;
  fullCopy: string | null;
} {
  if (!links.support) return { contact: null, fullCopy: null };
  const fullCopy = new URL(links.support.contact);
  fullCopy.searchParams.set("intent", "data-copy");
  return { contact: links.support.contact, fullCopy: fullCopy.toString() };
}

/** Bid lists the organisations a person belongs to and their role in each; null without Bid. */
export function buildOrganisationsLink(
  config: Pick<LaxAccountConfig, "bidPublicUrl">,
): string | null {
  return config.bidPublicUrl ? new URL("/organisations", config.bidPublicUrl).toString() : null;
}

export type StaffPlatformLinkVm = { product: "bid" | "shop"; label: string; href: string };

export type PayoutLaunchLinkVm = { label: string; href: string };

/** Product-owned payout onboarding entry points (Account does not read balances or Connect state). */
export function buildPayoutLaunchLinks(
  config: Pick<LaxAccountConfig, "bidPublicUrl" | "shopPublicUrl" | "laxArtPublicUrl">,
): PayoutLaunchLinkVm[] {
  const links: PayoutLaunchLinkVm[] = [];
  if (config.bidPublicUrl) {
    links.push({
      label: `${LAX_PRODUCT_NAMES.bid} payouts`,
      href: new URL("/selling/payout-setup", config.bidPublicUrl).toString(),
    });
  }
  const artPayouts = config.laxArtPublicUrl ?? config.shopPublicUrl;
  if (artPayouts) {
    links.push({
      label: `${LAX_PRODUCT_NAMES.art} payouts`,
      href: new URL("/account/payouts", artPayouts).toString(),
    });
  }
  return links;
}

/** Admin launch links for the platforms in the ID token; platforms without a configured URL are skipped. */
export function buildStaffPlatformLinks(
  config: Pick<LaxAccountConfig, "bidPublicUrl" | "shopAdminUrl">,
  platforms: LaxStaffPlatformsClaim,
): StaffPlatformLinkVm[] {
  const targets = {
    bid: {
      label: `${LAX_PRODUCT_NAMES.bid} admin`,
      href: config.bidPublicUrl ? `${config.bidPublicUrl}/admin` : null,
    },
    shop: { label: "lax shop admin", href: config.shopAdminUrl ?? null },
  };
  return platforms.flatMap((product) => {
    const { label, href } = targets[product];
    return href ? [{ product, label, href }] : [];
  });
}
