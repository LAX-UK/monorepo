import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";
import type { CredentialEmailInput } from "../ports/email-sender.js";
import { buildEmailAndPasswordBlock } from "./email-password.js";
import { buildEmailVerificationBlock } from "./email-verification.js";
import { buildExistingAccountSignUpNotice } from "./existing-account-sign-up.js";

const ISSUER = "http://localhost:3003";
const PASSWORD = "correct-horse-battery-staple-32";
const SECRET = "test-secret-that-is-long-enough";

async function issuer() {
  const rows: Record<string, Record<string, unknown>[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const sent: CredentialEmailInput[] = [];
  const queue = { down: false };
  const credentialEmail = {
    send: vi.fn(async (input: CredentialEmailInput) => {
      if (queue.down) throw new Error("queue down");
      sent.push(input);
    }),
  };
  const onFailure = vi.fn();
  const emailVerification = buildEmailVerificationBlock({ credentialEmail });
  const auth = betterAuth({
    secret: SECRET,
    baseURL: ISSUER,
    trustedOrigins: [ISSUER],
    database: memoryAdapter(rows),
    emailAndPassword: buildEmailAndPasswordBlock({
      credentialEmail,
      requireEmailVerification: true,
      sessionsSettingsUrl: "https://account.example.test/account/security",
      onExistingUserSignUp: buildExistingAccountSignUpNotice({
        credentialEmail,
        sendVerificationEmail: emailVerification.sendVerificationEmail,
        secret: SECRET,
        issuerUrl: ISSUER,
        verificationExpiresInSec: 86_400,
        onFailure,
      }),
    }),
    emailVerification,
  });
  const signUp = async (email: string, callbackURL?: string) => {
    const response = await auth.handler(
      new Request(`${ISSUER}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ISSUER },
        body: JSON.stringify({
          email,
          password: PASSWORD,
          name: "Person",
          ...(callbackURL ? { callbackURL } : {}),
        }),
      }),
    );
    // The email is handed over in the background.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return response;
  };
  const markVerified = (email: string) => {
    const row = rows.user?.find((candidate) => candidate.email === email);
    if (row) row.emailVerified = true;
  };
  return { signUp, markVerified, sent, onFailure, queue };
}

const shapeOf = async (response: Response) => {
  const body = (await response.json()) as { token: unknown; user: Record<string, unknown> };
  // The in-memory store omits an unset `image`, where the real database returns it as null.
  const userKeys = Object.keys(body.user)
    .filter((key) => key !== "image")
    .sort();
  return { status: response.status, token: body.token, userKeys };
};

describe("sign-up with an address that already has an account", () => {
  it("emails a verified holder a way to sign in or reset the password", async () => {
    const { signUp, markVerified, sent } = await issuer();
    await signUp("holder@example.test");
    markVerified("holder@example.test");
    sent.length = 0;

    await signUp("holder@example.test");

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      template: "account-exists",
      to: "holder@example.test",
      vars: {
        signInUrl: `${ISSUER}/login`,
        resetPasswordUrl: `${ISSUER}/forgot-password`,
      },
    });
  });

  it("sends a fresh verification link when the account never confirmed its address", async () => {
    const { signUp, sent } = await issuer();
    await signUp("pending@example.test");
    sent.length = 0;

    await signUp("pending@example.test", `${ISSUER}/account`);

    expect(sent).toHaveLength(1);
    const [mail] = sent;
    expect(mail?.template).toBe("verify-email");
    expect(mail?.to).toBe("pending@example.test");
    const url = String((mail?.vars as { verificationUrl: string }).verificationUrl);
    expect(url).toContain(`${ISSUER}/api/auth/verify-email?token=`);
    expect(decodeURIComponent(url)).toContain(`callbackURL=${ISSUER}/account`);
  });

  it("answers a new, a verified and an unverified address in exactly the same way", async () => {
    const { signUp, markVerified } = await issuer();
    const fresh = await shapeOf(await signUp("new@example.test"));
    await signUp("verified@example.test");
    markVerified("verified@example.test");
    await signUp("unverified@example.test");

    const verified = await shapeOf(await signUp("verified@example.test"));
    const unverified = await shapeOf(await signUp("unverified@example.test"));

    expect(verified).toEqual(fresh);
    expect(unverified).toEqual(fresh);
  });

  it("still answers the same when the email cannot be sent, and logs no address", async () => {
    const { signUp, onFailure, queue } = await issuer();
    const fresh = await shapeOf(await signUp("someone@example.test"));
    queue.down = true;

    const again = await shapeOf(await signUp("someone@example.test"));

    expect(again).toEqual(fresh);
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain("someone@example.test");
  });
});
