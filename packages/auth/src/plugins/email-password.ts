import { AUTH_TIMINGS } from "../auth-timings.js";
import type { CredentialEmailSender, EmailSender } from "../ports/email-sender.js";
import type { SecurityNoticePublisher } from "../ports/security-notice.js";
import { sendCredentialEmail } from "./credential-email.js";

type RevokeSessions = (userId: string) => Promise<number>;

export function buildEmailAndPasswordBlock(options: {
  email?: EmailSender | undefined;
  credentialEmail?: CredentialEmailSender | undefined;
  securityNotices?: SecurityNoticePublisher | undefined;
  requireEmailVerification?: boolean | undefined;
  revokeAllSessions?: RevokeSessions | undefined;
  sessionsSettingsUrl: string;
  /**
   * Confirms the address of an account that had never confirmed it. A reset link reaches only the
   * owner of the inbox, so finishing one proves the address.
   */
  confirmEmailAfterReset?:
    | ((user: {
        id: string;
        email: string;
        name: string;
        emailVerified?: boolean;
      }) => Promise<void>)
    | undefined;
  /** Tells the holder of an existing account that someone signed up with their address. */
  onExistingUserSignUp?:
    | ((
        data: {
          user: { id: string; email: string; name: string; emailVerified: boolean };
        },
        request?: Request,
      ) => Promise<void>)
    | undefined;
}) {
  const {
    email,
    credentialEmail,
    securityNotices,
    requireEmailVerification,
    revokeAllSessions,
    sessionsSettingsUrl,
    onExistingUserSignUp,
    confirmEmailAfterReset,
  } = options;
  return {
    enabled: true,
    ...(onExistingUserSignUp ? { onExistingUserSignUp } : {}),
    requireEmailVerification: requireEmailVerification ?? true,
    resetPasswordTokenExpiresIn: AUTH_TIMINGS.resetPasswordExpiresSec,
    sendResetPassword: async ({
      user: authUser,
      url,
      token,
    }: { user: { id: string; email: string; name: string }; url: string; token: string }) => {
      await sendCredentialEmail(credentialEmail, {
        template: "reset-password",
        to: authUser.email,
        userId: authUser.id,
        token,
        vars: {
          resetLink: url,
          userEmail: authUser.email,
          userName: authUser.name,
          expirationMinutes: Math.round(AUTH_TIMINGS.resetPasswordExpiresSec / 60),
        },
      });
    },
    onPasswordReset: async ({
      user: authUser,
    }: { user: { id: string; email: string; name: string; emailVerified?: boolean } }) => {
      let revokedCount = 0;
      try {
        if (revokeAllSessions) {
          revokedCount = await revokeAllSessions(authUser.id);
        }
      } catch (e) {
        console.error("[auth] revokeAllSessions on password reset failed", {
          userId: authUser.id,
          error: e instanceof Error ? e.message : String(e),
        });
        email
          ?.enqueue({
            template: "password-changed-sessions-not-revoked",
            to: authUser.email,
            userId: authUser.id,
            category: "auth",
            vars: {
              userName: authUser.name,
              sessionsSettingsUrl,
            },
          })
          .catch((err: unknown) => {
            console.error("[auth] enqueue password-changed-sessions-not-revoked failed", {
              userId: authUser.id,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        throw e;
      }
      // After the sign-ins are ended, and never failing the reset: the password has changed.
      if (authUser.emailVerified !== true) {
        try {
          await confirmEmailAfterReset?.(authUser);
        } catch (e) {
          console.error("[auth] confirming the address after a password reset failed", {
            userId: authUser.id,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      void securityNotices?.notify({
        kind: "password_changed",
        userId: authUser.id,
        at: new Date(),
      });
      if (revokedCount > 0) {
        email
          ?.enqueue({
            template: "password-changed-elsewhere",
            to: authUser.email,
            userId: authUser.id,
            category: "auth",
            vars: { userName: authUser.name },
          })
          .catch((err: unknown) => {
            console.error("[auth] enqueue password-changed-elsewhere failed", {
              userId: authUser.id,
              error: err instanceof Error ? err.message : String(err),
            });
          });
      }
    },
  };
}
