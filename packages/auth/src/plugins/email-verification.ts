import { AUTH_TIMINGS } from "../auth-timings.js";
import type { CredentialEmailSender, EmailSender } from "../ports/email-sender.js";
import { sendCredentialEmail } from "./credential-email.js";

function isResend(request: Request | undefined): boolean {
  try {
    return (
      request !== undefined && new URL(request.url).pathname.endsWith("/send-verification-email")
    );
  } catch {
    return false;
  }
}

export function buildEmailVerificationBlock(options?: {
  email?: EmailSender | undefined;
  credentialEmail?: CredentialEmailSender | undefined;
  onEmailVerified?:
    | ((authUser: { id: string; email: string; name: string }) => Promise<void>)
    | undefined;
  /**
   * Sends an account whose address was never confirmed a link to choose its password. Used for
   * a resend request: the password it holds may have been chosen by someone else. Not used when
   * the person is signed in to the account, whose own password must stay.
   */
  /** Whether the request carries a sign-in of the account itself, which then needs no setup link. */
  hasSessionFor?: ((request: Request | undefined, userId: string) => Promise<boolean>) | undefined;
  sendAccountSetupLink?:
    | ((user: { id: string; email: string; name: string }) => Promise<void>)
    | undefined;
}) {
  const email = options?.email;
  const credentialEmail = options?.credentialEmail;
  const onEmailVerified = options?.onEmailVerified;
  const sendAccountSetupLink = options?.sendAccountSetupLink;
  const hasSessionFor = options?.hasSessionFor;
  return {
    sendOnSignUp: true,
    sendOnSignIn: false,
    autoSignInAfterVerification: true,
    expiresIn: AUTH_TIMINGS.emailVerificationExpiresSec,
    sendVerificationEmail: async (
      {
        user: authUser,
        url,
        token,
      }: {
        user: { id: string; email: string; name: string; emailVerified?: boolean };
        url: string;
        token: string;
      },
      request?: Request,
    ) => {
      // The public resend endpoint is how a stranger's sign-up gets a second mail to someone's
      // address, so for an unconfirmed account it sends the choose-a-password link instead.
      if (
        sendAccountSetupLink &&
        authUser.emailVerified !== true &&
        isResend(request) &&
        !(await hasSessionFor?.(request, authUser.id))
      ) {
        await sendAccountSetupLink(authUser);
        return;
      }
      await sendCredentialEmail(credentialEmail, {
        template: "verify-email",
        to: authUser.email,
        userId: authUser.id,
        token,
        vars: { verificationUrl: url, userName: authUser.name },
      });
    },
    afterEmailVerification: async (authUser: { id: string; email: string; name: string }) => {
      if (onEmailVerified) {
        try {
          await onEmailVerified(authUser);
        } catch (err) {
          console.error("[auth] onEmailVerified failed", {
            userId: authUser.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      email
        ?.enqueue({
          template: "welcome",
          to: authUser.email,
          userId: authUser.id,
          category: "transactional",
          vars: { userName: authUser.name },
        })
        .catch((err: unknown) => {
          console.error("[auth] enqueue welcome failed", {
            userId: authUser.id,
            error: err instanceof Error ? err.message : String(err),
          });
        });
    },
  };
}
