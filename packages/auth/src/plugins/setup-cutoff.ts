import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";

/** The row that marks when an unconfirmed account was handed a choose-a-password link. */
export const SETUP_CUTOFF_PREFIX = "setup-cutoff:";

export const setupCutoffIdentifier = (userId: string) => `${SETUP_CUTOFF_PREFIX}${userId}`;

/** The part of Better Auth's adapter the cut-off row needs. */
export type SetupCutoffStore = {
  deleteVerificationByIdentifier(identifier: string): Promise<unknown>;
  createVerificationValue(input: {
    identifier: string;
    value: string;
    expiresAt: Date;
  }): Promise<unknown>;
};

/**
 * Notes that from `now` on, only the choose-a-password link may finish the account. The row ends
 * when the longest-lived earlier verification link would have, and is removed once the account is
 * set up. Older cut-offs are replaced, not stacked.
 */
export async function recordSetupCutoff(
  store: SetupCutoffStore,
  input: { userId: string; now: Date; ttlSec: number },
): Promise<void> {
  const identifier = setupCutoffIdentifier(input.userId);
  await store.deleteVerificationByIdentifier(identifier);
  await store.createVerificationValue({
    identifier,
    value: input.now.toISOString(),
    expiresAt: new Date(input.now.getTime() + input.ttlSec * 1000),
  });
}

/** The email and issue time carried by a verification token; read only to refuse it. */
function claimsOf(token: unknown): { email: string; issuedAtMs: number } | null {
  if (typeof token !== "string") return null;
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: unknown;
      iat?: unknown;
    };
    if (typeof claims.email !== "string" || typeof claims.iat !== "number") return null;
    return { email: claims.email.toLowerCase(), issuedAtMs: claims.iat * 1000 };
  } catch {
    return null;
  }
}

/**
 * Refuses a verification link issued before the account was handed a choose-a-password link.
 *
 * The account's first password may have been set by someone else, so once the real owner has been
 * sent the setup link, an older verification link must not confirm the account with that password
 * still in place. The token is only read here, never trusted: a forged one can only be refused,
 * and the library still checks it for everything else. The person is sent to the page that
 * requests a password reset, a fixed address on the issuer.
 */
export function buildSetupCutoffPlugin(options: { issuerUrl: string }): BetterAuthPlugin {
  const issuer = options.issuerUrl.replace(/\/$/, "");
  return {
    id: "setup-cutoff",
    hooks: {
      before: [
        {
          matcher: (context) => context.path === "/verify-email",
          handler: createAuthMiddleware(async (ctx) => {
            const claims = claimsOf(ctx.query?.token);
            if (!claims) return;
            const found = await ctx.context.internalAdapter.findUserByEmail(claims.email);
            if (!found || found.user.emailVerified) return;
            const cutoff = await ctx.context.internalAdapter.findVerificationValue(
              setupCutoffIdentifier(found.user.id),
            );
            if (!cutoff || cutoff.expiresAt <= new Date()) return;
            if (claims.issuedAtMs + 1000 <= Date.parse(cutoff.value)) {
              throw ctx.redirect(`${issuer}/forgot-password`);
            }
          }),
        },
      ],
    },
  };
}
