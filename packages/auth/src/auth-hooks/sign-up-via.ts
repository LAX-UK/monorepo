import { EMAIL_SIGN_UP_PATH } from "./legal-acceptance.js";

/**
 * The field the hosted pages add to the request when the person reached them from lax auctions:
 * `{ signUpVia: "lax_auctions" }` in the email sign-up body, and the same in the social sign-in
 * `additionalData`, which comes back with the provider callback. The pages add it only when the
 * trusted hosted context is `auctions`.
 */
export const SIGN_UP_VIA_FIELD = "signUpVia";

/** The one value the issuer honours; anything else is ignored. */
export const SIGN_UP_VIA_LAX_AUCTIONS = "lax_auctions";

type EndpointContext = { path?: string | undefined; body?: unknown } | null | undefined;

function fieldOf(container: unknown): unknown {
  return typeof container === "object" && container !== null
    ? (container as Record<string, unknown>)[SIGN_UP_VIA_FIELD]
    : undefined;
}

/**
 * True when the request that is creating an account came from the lax auctions pages. It is a hint
 * from the browser, like the legal acceptance product: right for counting where clients come from,
 * not evidence of anything. The caller only asks while a user row is being inserted, so it can
 * never mark an account that already exists.
 */
export function signUpViaLaxAuctions(context: EndpointContext, oauthState: unknown): boolean {
  const carrier = context?.path === EMAIL_SIGN_UP_PATH ? context.body : oauthState;
  return fieldOf(carrier) === SIGN_UP_VIA_LAX_AUCTIONS;
}
