import { auctionsAuthoriseUrl } from "@/lib/auth/auctions-sign-in";

/** The relative address LAX Auctions' own sign-in comes back to, as its own links carry it. */
const ATG_CALLBACK_PATH = "/External/Callback";

export type AtgSsoLinkConfig = {
  /** Origin of LAX's sign-in service. */
  issuer: string;
  tenantId: string;
};

/**
 * A link that signs the visitor in to LAX Auctions with their LAX account, then lands on
 * `deepLink`. It is our own authorise address carrying the values LAX Auctions itself sends when
 * its sign-in button is used: the tenant, its callback as a relative path, and the page to
 * return to as a relative path. The sign-in service checks all three before it acts.
 */
export function atgSsoLink(deepLink: URL, config: AtgSsoLinkConfig): string {
  const { tenantId } = config;
  return auctionsAuthoriseUrl(config.issuer, {
    tenantId,
    redirectUrl: `${ATG_CALLBACK_PATH}?${new URLSearchParams({ tenantId }).toString()}`,
    returnUrl: `${deepLink.pathname}${deepLink.search}`,
  });
}
