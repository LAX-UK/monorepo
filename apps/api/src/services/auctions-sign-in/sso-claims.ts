import type { AuctionsSignInIdentity } from "@auction/validators";
import { ATG_SSO_AUDIENCE, type AtgSsoConfig } from "./config.js";

export type AtgSsoClaims = {
  sub: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  atg_tenant_id: string;
  given_name: string;
  family_name: string;
  email: string;
  email_verified: boolean;
  phone_number: string;
  phone_number_verified: boolean;
  atg_country_code: string;
};

/** Mandatory white-label claims for one person. `nowMs` is injected so tests fix the clock. */
export function buildAtgSsoClaims(
  identity: AuctionsSignInIdentity,
  config: Pick<AtgSsoConfig, "issuer" | "tenantId" | "tokenLifetimeSec">,
  nowMs: number,
): AtgSsoClaims {
  const iat = Math.floor(nowMs / 1000);
  return {
    sub: identity.email,
    iss: config.issuer,
    aud: ATG_SSO_AUDIENCE,
    iat,
    exp: iat + config.tokenLifetimeSec,
    atg_tenant_id: config.tenantId,
    given_name: identity.givenName,
    family_name: identity.familyName,
    email: identity.email,
    email_verified: identity.emailVerified,
    phone_number: identity.phoneNumber,
    phone_number_verified: identity.phoneNumberVerified,
    atg_country_code: identity.countryCode,
  };
}
