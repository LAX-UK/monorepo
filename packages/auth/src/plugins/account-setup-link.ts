import { generateRandomString } from "better-auth/crypto";
import type { CredentialEmailSender } from "../ports/email-sender.js";
import { sendCredentialEmail } from "./credential-email.js";
import { type SetupCutoffStore, recordSetupCutoff } from "./setup-cutoff.js";

type SetupUser = { id: string; email: string; name: string };

/** The part of Better Auth's context that stores a reset token and confirms an address. */
export type AccountSetupContext = {
  internalAdapter: SetupCutoffStore & {
    updateUser(id: string, data: { emailVerified: boolean }): Promise<unknown>;
  };
};

/** One calendar day (UTC), so repeat requests for one account share a mailing. */
export function dayKey(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** One window as long as the link lives, so a link is always still valid for requests in its window. */
function windowKey(at: Date, windowSec: number): number {
  return Math.floor(at.getTime() / (windowSec * 1000));
}

/**
 * The email for an account whose address was never confirmed: a link to choose a password, using
 * the same one-time token as "forgot password". Someone else may have chosen the password the
 * account holds, so a plain verification link must never be the way in; finishing this link
 * replaces that password, confirms the address and ends every earlier sign-in.
 *
 * The mailing is keyed per account and link lifetime, so repeated requests cannot flood the address
 * yet the person always has a mail whose link is still valid. Issuing the link also records a
 * cut-off, after which older verification links no longer confirm the account.
 */
export function buildAccountSetupLinkSender(options: {
  /** Better Auth's context; read when a link is made, because the instance is built after this. */
  context: () => Promise<AccountSetupContext>;
  credentialEmail?: CredentialEmailSender | undefined;
  /** The issuer's origin, where its hosted reset page and the library's endpoints live. */
  issuerUrl: string;
  /** How long the choose-a-password link lives. */
  expiresInSec: number;
  /** How long an earlier verification link could still be used, which the cut-off must outlast. */
  verificationExpiresInSec: number;
  now?: () => Date;
}): (user: SetupUser) => Promise<void> {
  const issuer = options.issuerUrl.replace(/\/$/, "");
  const now = options.now ?? (() => new Date());

  return async (user) => {
    const token = generateRandomString(24);
    const { internalAdapter } = await options.context();
    await recordSetupCutoff(internalAdapter, {
      userId: user.id,
      now: now(),
      ttlSec: options.verificationExpiresInSec,
    });
    await internalAdapter.createVerificationValue({
      identifier: `reset-password:${token}`,
      value: user.id,
      expiresAt: new Date(now().getTime() + options.expiresInSec * 1000),
    });
    const callbackURL = encodeURIComponent(`${issuer}/reset-password`);
    await sendCredentialEmail(options.credentialEmail, {
      template: "account-setup",
      to: user.email,
      userId: user.id,
      token: `${user.id}:${windowKey(now(), options.expiresInSec)}`,
      vars: {
        setupUrl: `${issuer}/api/auth/reset-password/${token}?callbackURL=${callbackURL}`,
        userName: user.name,
        expirationMinutes: Math.round(options.expiresInSec / 60),
      },
    });
  };
}
