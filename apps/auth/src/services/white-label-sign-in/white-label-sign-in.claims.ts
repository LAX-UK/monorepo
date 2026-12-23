import type { AuctionsBidderProfile } from "@auction/identity-contracts";
import { ATG_SSO_AUDIENCE, type AtgSsoConfig } from "./white-label-sign-in.config.js";

type ReadyBidder = Extract<AuctionsBidderProfile, { status: "ready" }>;

/** The platform's mandatory claims. */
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

/**
 * Identity's confirmed email plus Bid's bidder details, as the platform names them. Pure: the
 * clock is passed in. Only a confirmed email reaches here, so `email_verified` is always true.
 */
export function buildAtgSsoClaims(input: {
  email: string;
  bidder: ReadyBidder;
  config: Pick<AtgSsoConfig, "issuer" | "tenantId" | "tokenLifetimeSec">;
  nowMs: number;
}): AtgSsoClaims {
  const iat = Math.floor(input.nowMs / 1000);
  return {
    sub: input.email,
    iss: input.config.issuer,
    aud: ATG_SSO_AUDIENCE,
    iat,
    exp: iat + input.config.tokenLifetimeSec,
    atg_tenant_id: input.config.tenantId,
    given_name: input.bidder.givenName,
    family_name: input.bidder.familyName,
    email: input.email,
    email_verified: true,
    phone_number: input.bidder.phoneNumber,
    phone_number_verified: input.bidder.phoneNumberVerified,
    atg_country_code: input.bidder.countryCode,
  };
}
