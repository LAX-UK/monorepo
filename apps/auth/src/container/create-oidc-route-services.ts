import type { RegisteredOidcClientId } from "@auction/identity-contracts";
import type { IdentityDatabase } from "@auction/identity-db";
import type { Redis } from "ioredis";
import type pino from "pino";
import { createIdentityJwtSigner } from "../infrastructure/create-identity-jwt-signer.js";
import type { DeliveryOriginOverrides } from "../infrastructure/delivery-origin-overrides.js";
import type { JwksProvider } from "../infrastructure/jwks-provider.js";
import { DrizzleOidcRpSessionRepository } from "../infrastructure/oidc-session-adapters.js";
import { createTokenExchangePorts } from "../infrastructure/token-exchange-adapters.js";
import { RpInitiatedLogoutVerifier } from "../services/rp-initiated-logout-verifier.js";
import { TokenExchangeService } from "../services/token-exchange.service.js";
import type { AuthRouteServicesSlice } from "./auth-container-slices.js";
import { createOidcPhase3Services } from "./create-oidc-phase3-services.js";
import { createSsfServices } from "./create-ssf-services.js";

export function createOidcRouteServices(options: {
  db: IdentityDatabase;
  redis: Redis;
  issuer: string;
  jwks: JwksProvider;
  authSecret: string;
  recentStepUpMaxAgeSec: number;
  environment: "development" | "test" | "production";
  deliveryOriginOverrides?: DeliveryOriginOverrides;
  onBackchannelOutcome?: (outcome: "delivered" | "retry_scheduled" | "failed") => void;
  log?: pino.Logger;
  onSessionlessToken?: (clientId: RegisteredOidcClientId) => void;
}): AuthRouteServicesSlice {
  const identityJwtSigner = createIdentityJwtSigner({
    jwks: options.jwks,
    authSecret: options.authSecret,
  });
  const oidc = createOidcPhase3Services({
    db: options.db,
    redis: options.redis,
    issuer: options.issuer,
    jwks: options.jwks,
    identityJwtSigner,
    recentStepUpMaxAgeSec: options.recentStepUpMaxAgeSec,
    ...(options.deliveryOriginOverrides
      ? { deliveryOriginOverrides: options.deliveryOriginOverrides }
      : {}),
    ...(options.onBackchannelOutcome ? { onBackchannelOutcome: options.onBackchannelOutcome } : {}),
    ...(options.log
      ? {
          onCorrelationFailure: (reason) => {
            options.log?.warn({ reason }, "oidc_authorization_code_correlation_failed");
          },
        }
      : {}),
  });
  return {
    oidc: {
      ...oidc,
      rpInitiatedLogout: new RpInitiatedLogoutVerifier(options.issuer, options.jwks),
      tokenExchange: new TokenExchangeService(
        createTokenExchangePorts({
          db: options.db,
          issuer: options.issuer,
          jwks: options.jwks,
          signer: identityJwtSigner,
          sessions: new DrizzleOidcRpSessionRepository(options.db),
        }),
        {
          onSessionlessToken: (clientId) => {
            options.onSessionlessToken?.(clientId);
            options.log?.warn({ clientId }, "token_exchange_subject_token_without_session");
          },
        },
      ),
    },
    ssf: createSsfServices({
      db: options.db,
      issuer: options.issuer.replace(/\/+$/, ""),
      identityJwtSigner,
      environment: options.environment,
      ...(options.deliveryOriginOverrides
        ? { deliveryOriginOverrides: options.deliveryOriginOverrides }
        : {}),
    }),
  };
}
