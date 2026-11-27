import { type AtgSsoConfig, BID_CONTINUE_PATH } from "./white-label-sign-in.config.js";
import { type AuthoriseParams, authoriseQuery } from "./white-label-sign-in.params.js";

/**
 * Why Identity sends a person to Bid's continue page instead of on to the platform. The page
 * acts on it (confirm email, complete details, explain) rather than re-deciding, so the two
 * services can never bounce a person between them.
 */
export type BidContinueReason =
  | "sign_in"
  | "details"
  | "email_unverified"
  | "email_unusable"
  | "unavailable";

/** Bid's continue page, carrying the platform's values unchanged plus the reason. */
export function bidContinueUrl(
  config: Pick<AtgSsoConfig, "bidOrigin">,
  params: AuthoriseParams,
  reason: BidContinueReason,
): string {
  const query = new URLSearchParams(authoriseQuery(params));
  if (reason !== "sign_in") query.set("reason", reason);
  return `${config.bidOrigin}${BID_CONTINUE_PATH}?${query.toString()}`;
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
