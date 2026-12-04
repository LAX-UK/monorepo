import type { CredentialEmailSender } from "../ports/email-sender.js";
import { dayKey } from "./account-setup-link.js";
import { sendCredentialEmail } from "./credential-email.js";

type ExistingUser = { id: string; email: string; name: string; emailVerified: boolean };

/**
 * What happens when someone signs up with an address that already has an account.
 *
 * The sign-up page answers exactly as it does for a new address (no account is revealed on
 * screen), so the person who owns the address is told by email instead. A verified account is
 * pointed to sign-in and password reset. An account that never confirmed its address is sent a
 * link to choose a password, never a plain verification link: whoever created it first chose its
 * password, so confirming the address alone would sign the real owner into their account.
 *
 * The mail is made before the sign-up request ends, so the link is stored in the request's own
 * transaction, and a failure is logged and never reaches the response. Each account is mailed at
 * most once a day, and the sign-up limiter also caps attempts per address.
 */
export function buildExistingAccountSignUpNotice(options: {
  credentialEmail?: CredentialEmailSender | undefined;
  sendAccountSetupLink: (user: ExistingUser) => Promise<void>;
  /** The issuer's origin, where its sign-in and reset pages live. */
  issuerUrl: string;
  now?: () => Date;
  onFailure?: ((userId: string, error: unknown) => void) | undefined;
}): (data: { user: ExistingUser }, request?: Request) => Promise<void> {
  const issuer = options.issuerUrl.replace(/\/$/, "");
  const now = options.now ?? (() => new Date());

  async function deliver(user: ExistingUser): Promise<void> {
    if (!user.emailVerified) {
      await options.sendAccountSetupLink(user);
      return;
    }
    await sendCredentialEmail(options.credentialEmail, {
      template: "account-exists",
      to: user.email,
      userId: user.id,
      token: `${user.id}:${dayKey(now())}`,
      vars: {
        signInUrl: `${issuer}/login`,
        resetPasswordUrl: `${issuer}/forgot-password`,
        userName: user.name,
      },
    });
  }

  return async ({ user }) => {
    await deliver(user).catch((error: unknown) => options.onFailure?.(user.id, error));
  };
}
