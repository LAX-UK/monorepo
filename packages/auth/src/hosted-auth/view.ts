import type { HostedBrandProfile, HostedNamedProduct } from "./brand.js";
import { selectHostedBrand } from "./brand.js";
import { HOSTED_COPY } from "./copy.js";
import type { HostedAuthFlow } from "./flow-context.js";
import { continuationHref, parseHostedAuthFlow } from "./flow-context.js";

export type HostedAuthCapabilities = {
  googleEnabled: boolean;
  appleEnabled: boolean;
  phoneEnabled: boolean;
  turnstileSiteKey: string | null;
  shopOrigin: string;
  artOrigin: string;
  shopAdminOrigin: string;
  bidOrigin: string;
  /** lax auctions, when single sign-on is on: where "Back to lax auctions" goes. */
  auctionsOrigin?: string;
  accountOrigin?: string;
  /** Passkeys are on: the sign-in pages offer them. Off unless the environment turns them on. */
  passkeysEnabled?: boolean;
  emailFirst: boolean;
  requireEmailVerification: boolean;
  /**
   * The products this deployment offers, which the one-account promise names. Unset: all of
   * them. lax bid is always offered.
   */
  offeredProducts?: readonly HostedNamedProduct[];
};

export type HostedAuthPageConfig = {
  authorizeResumePath: string | null;
  loginPath: string;
  twoFactorPath: string;
  restartUrl: string;
  contactUrl: string;
  allowedRedirectOrigins: string[];
  turnstileSiteKey: string | null;
  requireEmailVerification: boolean;
};

export type HostedAuthView = {
  flow: HostedAuthFlow;
  brand: HostedBrandProfile;
  config: HostedAuthPageConfig;
  capabilities: HostedAuthCapabilities;
};

function trimOrigin(origin: string): string {
  return origin.replace(/\/$/, "");
}

/** The contact page on every product site; Shop's redirects to its help page's contact section. */
const PRODUCT_CONTACT_PATH = "/contact";

/**
 * The contact page of the product the person came from. Shop admin is lax shop's staff side, so it
 * uses Shop's. lax account has no signed-out contact page of its own and, like its Help page, uses
 * the family contact page on Bid, which is also the fallback when the product is unknown.
 */
export function hostedContactUrl(
  product: HostedAuthFlow["product"],
  capabilities: HostedAuthCapabilities,
): string {
  const origin =
    product === "shop" || product === "shop-admin"
      ? capabilities.shopOrigin
      : product === "art"
        ? capabilities.artOrigin
        : capabilities.bidOrigin;
  return `${trimOrigin(origin)}${PRODUCT_CONTACT_PATH}`;
}

export function buildHostedAuthPageConfig(
  flow: HostedAuthFlow,
  capabilities: HostedAuthCapabilities,
): HostedAuthPageConfig {
  const restartUrl =
    flow.product === "shop"
      ? `${trimOrigin(capabilities.shopOrigin)}/login`
      : flow.product === "art"
        ? `${trimOrigin(capabilities.artOrigin)}/login`
        : flow.product === "shop-admin"
          ? `${trimOrigin(capabilities.shopAdminOrigin)}/`
          : flow.product === "bid"
            ? `${trimOrigin(capabilities.bidOrigin)}/login`
            : flow.product === "account" && capabilities.accountOrigin
              ? `${trimOrigin(capabilities.accountOrigin)}/api/auth/login`
              : "/login";
  return {
    authorizeResumePath: flow.authorizeResumePath,
    loginPath: flow.loginPath,
    twoFactorPath: continuationHref("/two-factor", flow),
    restartUrl,
    contactUrl: hostedContactUrl(flow.product, capabilities),
    allowedRedirectOrigins: flow.allowedRedirectOrigins,
    turnstileSiteKey: capabilities.turnstileSiteKey,
    requireEmailVerification: capabilities.requireEmailVerification,
  };
}

export function createHostedAuthView(
  searchParams: URLSearchParams,
  capabilities: HostedAuthCapabilities,
  loginPrompt: URLSearchParams | null = null,
): HostedAuthView {
  const flow = parseHostedAuthFlow(searchParams, loginPrompt);
  return {
    flow,
    brand: selectHostedBrand(flow.clientId),
    config: buildHostedAuthPageConfig(flow, capabilities),
    capabilities,
  };
}

export const EMPTY_HOSTED_AUTH_CAPABILITIES: HostedAuthCapabilities = {
  googleEnabled: false,
  appleEnabled: false,
  phoneEnabled: false,
  turnstileSiteKey: null,
  shopOrigin: "http://localhost:3020",
  artOrigin: "http://localhost:3050",
  shopAdminOrigin: "http://localhost:3030",
  bidOrigin: "http://localhost:3000",
  emailFirst: true,
  requireEmailVerification: true,
};

export function hostedAuthViewFromSearch(
  search: string | URLSearchParams | undefined,
  capabilities: HostedAuthCapabilities = EMPTY_HOSTED_AUTH_CAPABILITIES,
  /** The provider's verified `oidc_login_prompt` request; see `parseHostedAuthFlow`. */
  loginPrompt: URLSearchParams | null = null,
): HostedAuthView {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search ?? "");
  return createHostedAuthView(params, capabilities, loginPrompt);
}

export type HostedProductBackLink = {
  href: string;
  label: string;
};

/** Shop admin has no signed-out page, so a back link would loop straight back to sign-in. */
export function resolveHostedProductBackLink(view: HostedAuthView): HostedProductBackLink | null {
  const { flow, capabilities } = view;
  if (flow.product === "bid" && flow.context === "auctions") {
    return capabilities.auctionsOrigin
      ? backLink(capabilities.auctionsOrigin, HOSTED_COPY.products.auctions)
      : null;
  }
  const origin =
    flow.product === "shop"
      ? capabilities.shopOrigin
      : flow.product === "art"
        ? capabilities.artOrigin
        : flow.product === "bid"
          ? capabilities.bidOrigin
          : null;
  if (!origin) return null;
  const label =
    flow.product === "shop"
      ? HOSTED_COPY.products.shop
      : flow.product === "art"
        ? HOSTED_COPY.products.art
        : HOSTED_COPY.products.bid;
  return backLink(origin, label);
}

function backLink(origin: string, productLabel: string): HostedProductBackLink {
  return { href: trimOrigin(origin), label: `Back to ${productLabel}` };
}
