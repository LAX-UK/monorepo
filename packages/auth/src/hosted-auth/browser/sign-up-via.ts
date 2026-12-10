/** Must match SIGN_UP_VIA_FIELD and SIGN_UP_VIA_LAX_AUCTIONS, which the issuer reads at account creation. */
const SIGN_UP_VIA_FIELD = "signUpVia";
const SIGN_UP_VIA_LAX_AUCTIONS = "lax_auctions";

/**
 * What the page tells the issuer about where the person came from. Only the lax auctions value
 * is passed on; a missing or any other attribute adds nothing.
 */
export function signUpViaFields(via: string | undefined): Record<string, string> {
  return via === SIGN_UP_VIA_LAX_AUCTIONS ? { [SIGN_UP_VIA_FIELD]: via } : {};
}
