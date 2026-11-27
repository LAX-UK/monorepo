import {
  AUCTIONS_SIGN_IN_BID_PATH,
  AUCTIONS_SIGN_OUT_FAILED_BID_PATH,
  type AuctionsSignInReason,
} from "@auction/identity-contracts";
import type { AtgSsoConfig } from "./white-label-sign-in.config.js";
import { type AuthoriseParams, authoriseQuery } from "./white-label-sign-in.params.js";

/**
 * Bid's continue page, carrying the platform's values unchanged plus the reason. Every hand-off
 * names its reason (including `sign_in`), so the page never re-decides on its own session.
 */
export function bidContinueUrl(
  config: Pick<AtgSsoConfig, "bidOrigin">,
  params: AuthoriseParams,
  reason: AuctionsSignInReason,
): string {
  const query = new URLSearchParams(authoriseQuery(params));
  query.set("reason", reason);
  return `${config.bidOrigin}${AUCTIONS_SIGN_IN_BID_PATH}?${query.toString()}`;
}

/**
 * Bid's page for a sign-out that failed. It gets the return address that was already checked,
 * so "Try again" repeats the same sign-out.
 */
export function bidSignOutFailedUrl(
  config: Pick<AtgSsoConfig, "bidOrigin">,
  returnUrl: URL,
): string {
  const query = new URLSearchParams({ redirectUrl: returnUrl.href });
  return `${config.bidOrigin}${AUCTIONS_SIGN_OUT_FAILED_BID_PATH}?${query.toString()}`;
}

/**
 * Bid's sign-in page with no query: it explains that the link isn't valid and offers the way
 * back. Nothing from the refused request is carried over.
 */
export function bidInvalidLinkUrl(config: Pick<AtgSsoConfig, "bidOrigin">): string {
  return `${config.bidOrigin}${AUCTIONS_SIGN_IN_BID_PATH}`;
}

export function bidSuspendedUrl(config: Pick<AtgSsoConfig, "bidOrigin">): string {
  return `${config.bidOrigin}/account-suspended`;
}

/** `{identityUrl}/signin-sso?jwt=…&tenantId=…&redirectUrl=…&returnUrl=…`, keeping any base path. */
export function platformSignInUrl(
  config: Pick<AtgSsoConfig, "identityUrl">,
  params: AuthoriseParams,
  jwt: string,
): string {
  const base = new URL(config.identityUrl.toString());
  if (!base.pathname.endsWith("/")) base.pathname = `${base.pathname}/`;
  base.search = "";
  base.hash = "";
  const target = new URL("signin-sso", base);
  target.search = new URLSearchParams({
    jwt,
    tenantId: params.tenantId,
    redirectUrl: params.redirectUrl,
    returnUrl: params.returnUrl,
  }).toString();
  return target.toString();
}
