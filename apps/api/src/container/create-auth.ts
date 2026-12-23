import type { Database } from "@auction/db";
import { issuerJwksUrl } from "@auction/identity-contracts";
import { DrizzleStaffRoleAssignmentReader } from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import {
  BidContextEnrichedAuthenticator,
  IdentityPrincipalAuthenticator,
} from "../infrastructure/bid-context-enriched-authenticator.js";
import { DrizzleBidUserContextLoader } from "../infrastructure/drizzle-bid-user-context.loader.js";
import { JwtAuthenticator } from "../infrastructure/jwt-authenticator.js";
import { ProfilelessPortfolioReadAuthenticator } from "../infrastructure/profileless-portfolio-read-authenticator.js";
import { ShortLivedStaffContextLoader } from "../infrastructure/short-lived-staff-context.loader.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";

export type CreateAuthenticatorInput = {
  env: Env;
  db: Database;
};

export type ContainerAuthenticators = {
  authenticator: IAuthenticator;
  /** Same checks, but a verified identity with no Bid profile yet is let through as holding nothing. */
  portfolioReadAuthenticator: IAuthenticator;
};

export function createContainerAuthenticator(input: CreateAuthenticatorInput): IAuthenticator {
  return createContainerAuthenticators(input).authenticator;
}

export function createContainerAuthenticators(
  input: CreateAuthenticatorInput,
): ContainerAuthenticators {
  const { env, db } = input;
  const issuer = env.OIDC_ISSUER_URL;
  const internalBaseUrl = env.OIDC_INTERNAL_BASE_URL ?? issuer;
  const identityResolver = new JwtAuthenticator({
    issuer,
    jwksUrl: issuerJwksUrl(internalBaseUrl),
    audience: env.JWT_AUDIENCE,
    allowLegacyLaxApiAudience: env.ALLOW_LEGACY_LAX_API_AUDIENCE,
    onLegacyAudienceAccepted: () => {
      console.warn(
        JSON.stringify({
          event: "identity_legacy_audience_accepted",
          audience: "lax-api",
          removalCriterion: "zero_acceptances_for_30_days",
        }),
      );
    },
  });
  const bidContextLoader = new ShortLivedStaffContextLoader(
    new DrizzleBidUserContextLoader(db, new DrizzleStaffRoleAssignmentReader(db)),
  );
  const identity = new IdentityPrincipalAuthenticator(identityResolver);
  const authenticator = new BidContextEnrichedAuthenticator(identity, bidContextLoader);
  return {
    authenticator,
    portfolioReadAuthenticator: new ProfilelessPortfolioReadAuthenticator(
      authenticator,
      identity,
      bidContextLoader,
    ),
  };
}
