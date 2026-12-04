import { randomUUID } from "node:crypto";
import { createEmailVerificationToken } from "better-auth/api";
import type { CredentialEmailSender } from "../ports/email-sender.js";
import { sendCredentialEmail } from "./credential-email.js";

type ExistingUser = { id: string; email: string; name: string; emailVerified: boolean };

type SendVerificationEmail = (
  input: { user: { id: string; email: string; name: string }; url: string; token: string },
  request?: Request,
) => Promise<void>;

/**
 * What happens when someone signs up with an address that already has an account.
 *
 * The sign-up page answers exactly as it does for a new address (no account is revealed on
 * screen), so the person who owns the address is told by email instead: a verified account is
 * pointed to sign-in and password reset, and an account that never confirmed its address gets a
 * fresh verification link. The returned function hands the work to the background and resolves at
 * once, so the response takes no longer for an existing address than for a new one.
 *
 * How often one address can be mailed is limited by the sign-up limiter, which counts every
 * sign-up attempt per address before this runs.
 */
export function buildExistingAccountSignUpNotice(options: {
  credentialEmail?: CredentialEmailSender | undefined;
  sendVerificationEmail: SendVerificationEmail;
  secret: string;
  /** The issuer's origin, where its sign-in, reset and verification pages live. */
  issuerUrl: string;
  verificationExpiresInSec: number;
  onFailure?: ((userId: string, error: unknown) => void) | undefined;
}): (data: { user: ExistingUser }, request?: Request) => Promise<void> {
  const issuer = options.issuerUrl.replace(/\/$/, "");

  async function deliver(user: ExistingUser, request?: Request): Promise<void> {
    if (user.emailVerified) {
      await sendCredentialEmail(options.credentialEmail, {
        template: "account-exists",
        to: user.email,
        userId: user.id,
        // A new key each time: every attempt is a fresh request from someone, and the sign-up
        // limiter already caps how many reach this point.
        token: randomUUID(),
        vars: {
          signInUrl: `${issuer}/login`,
          resetPasswordUrl: `${issuer}/forgot-password`,
          userName: user.name,
        },
      });
      return;
    }
    const token = await createEmailVerificationToken(
      options.secret,
      user.email,
      undefined,
      options.verificationExpiresInSec,
    );
    const callbackURL = encodeURIComponent(await callbackUrlOf(request));
    await options.sendVerificationEmail({
      user,
      url: `${issuer}/api/auth/verify-email?token=${token}&callbackURL=${callbackURL}`,
      token,
    });
  }

  return async ({ user }, request) => {
    void deliver(user, request).catch((error: unknown) => options.onFailure?.(user.id, error));
  };
}

/** Where the person was heading when they signed up; the sign-up route already vetted it. */
async function callbackUrlOf(request: Request | undefined): Promise<string> {
  try {
    const body = (await request?.json()) as { callbackURL?: unknown } | undefined;
    return typeof body?.callbackURL === "string" && body.callbackURL ? body.callbackURL : "/";
  } catch {
    return "/";
  }
}
