import type { IdentityDatabase } from "@auction/identity-db";
import { DrizzleOidcRpSessionRepository } from "../infrastructure/oidc-session-adapters.js";
import {
  type TwoFactorAuthorizeGate,
  createDrizzleTwoFactorEnrolmentReader,
  createTwoFactorAuthorizeGate,
} from "../infrastructure/two-factor-authorize-gate.middleware.js";
import type { TwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";

/**
 * The issuer's one two-step gate for every way an authorisation code is issued: the authorize
 * middleware runs it before Better Auth, and the request handler on every response that carries a
 * code (see `createIssuedAuthorizationCodeGate`).
 */
export function createIssuerTwoFactorAuthorizeGate(options: {
  db: IdentityDatabase;
  readRequirement: TwoFactorRequirementReader;
  issuerOrigin: string;
}): TwoFactorAuthorizeGate {
  return createTwoFactorAuthorizeGate({
    sessions: new DrizzleOidcRpSessionRepository(options.db),
    readRequirement: options.readRequirement,
    readEnrolment: createDrizzleTwoFactorEnrolmentReader(options.db),
    issuerOrigin: options.issuerOrigin.replace(/\/+$/, ""),
  });
}
