import type { createAuth } from "@auction/auth";
import type { IdentityDatabase } from "@auction/identity-db";
import type { Hono, MiddlewareHandler } from "hono";
import type pino from "pino";
import type { AuthAppEnv } from "../env.js";
import { DrizzleIdentitySubjectRepository } from "../infrastructure/drizzle-identity-subject-repository.js";
import { Hs256TokenSigner } from "../infrastructure/hs256-token-signer.js";
import { HttpAuctionsBidderReader } from "../infrastructure/http-auctions-bidder-reader.js";
import { HttpLaxAuctionsSignInRecorder } from "../infrastructure/http-lax-auctions-sign-in-recorder.js";
import { DrizzleOidcRpSessionRepository } from "../infrastructure/oidc-session-adapters.js";
import {
  BetterAuthWhiteLabelSessions,
  BrowserWhiteLabelSignOut,
  IdentityWhiteLabelAssurance,
  IdentityWhiteLabelSubjects,
} from "../infrastructure/white-label-sign-in.adapters.js";
import { createWhiteLabelSignInRoutes } from "../routes/white-label-sign-in.routes.js";
import type { BrowserSignOutService } from "../services/browser-sign-out.service.js";
import type { TwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import { loadAtgSsoConfig } from "../services/white-label-sign-in/white-label-sign-in.config.js";
import { bidInvalidLinkUrl } from "../services/white-label-sign-in/white-label-sign-in.redirects.js";
import { WhiteLabelSignInService } from "../services/white-label-sign-in/white-label-sign-in.service.js";

export type WhiteLabelSignInMountOptions = {
  env: AuthAppEnv;
  db: IdentityDatabase;
  auth: Pick<ReturnType<typeof createAuth>, "api">;
  authHandler(request: Request): Promise<Response>;
  signOut: Pick<BrowserSignOutService, "end">;
  /** The same requirement reader and staff check the issuer's two-step gate uses. */
  readTwoFactorRequirement: TwoFactorRequirementReader;
  isStaff(subjectId: string): Promise<boolean>;
  /** The issuer rate limit, keyed by main's trusted client-address resolver. */
  rateLimit: MiddlewareHandler;
  log: pino.Logger;
};

/**
 * Composition root for LAX Auctions (white-label) sign-in. Nothing is mounted while
 * `ATG_SSO_ENABLED` is off, so both routes answer 404.
 */
export function mountWhiteLabelSignIn(app: Hono, options: WhiteLabelSignInMountOptions): void {
  const { env } = options;
  const config = loadAtgSsoConfig(env);
  if (!config) return;
  const issuer = env.OIDC_ISSUER_URL.replace(/\/+$/, "");
  const log = options.log.child({ module: "white-label-sign-in" });
  const bidBase = env.IDENTITY_PRODUCT_USAGE_URL ?? env.API_INTERNAL_BASE_URL;
  const service = new WhiteLabelSignInService({
    config,
    sessions: new BetterAuthWhiteLabelSessions(options.auth),
    subjects: new IdentityWhiteLabelSubjects(new DrizzleIdentitySubjectRepository(options.db)),
    assurance: new IdentityWhiteLabelAssurance({
      isStaff: options.isStaff,
      readRequirement: options.readTwoFactorRequirement,
      sessions: new DrizzleOidcRpSessionRepository(options.db),
    }),
    bidders: new HttpAuctionsBidderReader({
      baseUrl: bidBase,
      clientId: env.IDENTITY_MACHINE_CLIENT_ID,
      clientSecret: env.IDENTITY_MACHINE_CLIENT_SECRET,
      timeoutMs: env.IDENTITY_SUBJECT_USAGE_TIMEOUT_MS,
    }),
    recorder: new HttpLaxAuctionsSignInRecorder(
      {
        baseUrl: bidBase,
        clientId: env.IDENTITY_MACHINE_CLIENT_ID,
        clientSecret: env.IDENTITY_MACHINE_CLIENT_SECRET,
      },
      log,
    ),
    signer: new Hs256TokenSigner(config.signingKey),
    signOut: new BrowserWhiteLabelSignOut({
      signOut: options.signOut,
      authHandler: options.authHandler,
      signOutUrl: `${issuer}/api/auth/sign-out`,
    }),
    now: Date.now,
  });
  app.route(
    "/",
    createWhiteLabelSignInRoutes({
      service,
      rateLimit: options.rateLimit,
      log,
      invalidLinkUrl: bidInvalidLinkUrl(config),
    }),
  );
}
