import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";
import type { CredentialEmailInput } from "../ports/email-sender.js";
import { buildAccountSetupLinkSender } from "./account-setup-link.js";
import { buildEmailAndPasswordBlock } from "./email-password.js";
import { buildEmailVerificationBlock } from "./email-verification.js";
import { buildExistingAccountSignUpNotice } from "./existing-account-sign-up.js";
import { buildSetupCutoffPlugin, setupCutoffIdentifier } from "./setup-cutoff.js";

const ISSUER = "http://localhost:3003";
const FIRST_PASSWORD = "aaaaaaaa-bbbbbbbb-cccccccc";
const OWNER_PASSWORD = "dddddddd-eeeeeeee-ffffffff";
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
  const clock = { now: new Date() };
  const instance: { current?: ReturnType<typeof betterAuth> } = {};
  const context = async () => {
    if (!instance.current) throw new Error("not ready");
    return instance.current.$context;
  };
  const sendAccountSetupLink = buildAccountSetupLinkSender({
    context,
    credentialEmail,
    issuerUrl: ISSUER,
    expiresInSec: 3600,
    verificationExpiresInSec: 86_400,
    now: () => clock.now,
  });
  const emailVerification = buildEmailVerificationBlock({
    credentialEmail,
    sendAccountSetupLink,
    hasSessionFor: async (request, userId) => {
      const session = await instance.current?.api
        .getSession({ headers: request?.headers ?? new Headers() })
        .catch(() => null);
      return session?.user.id === userId;
    },
  });
  const auth = betterAuth({
    secret: SECRET,
    baseURL: ISSUER,
    trustedOrigins: [ISSUER],
    database: memoryAdapter(rows),
    emailAndPassword: {
      ...buildEmailAndPasswordBlock({
        credentialEmail,
        requireEmailVerification: true,
        sessionsSettingsUrl: "https://account.example.test/account/security",
        revokeAllSessions: async (userId) => {
          const live = (await context()).internalAdapter;
          await live.deleteUserSessions(userId);
          return 1;
        },
        confirmEmailAfterReset: async (user) => {
          const { internalAdapter } = await context();
          await internalAdapter.updateUser(user.id, { emailVerified: true });
          await internalAdapter.deleteVerificationByIdentifier(setupCutoffIdentifier(user.id));
        },
        onExistingUserSignUp: buildExistingAccountSignUpNotice({
          credentialEmail,
          sendAccountSetupLink,
          issuerUrl: ISSUER,
          onFailure,
        }),
      }),
    },
    emailVerification,
    plugins: [buildSetupCutoffPlugin({ issuerUrl: ISSUER })],
  });
  instance.current = auth;
  const post = (path: string, body: unknown) =>
    auth.handler(
      new Request(`${ISSUER}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ISSUER },
        body: JSON.stringify(body),
      }),
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const signUp = async (email: string, password = FIRST_PASSWORD) => {
    const response = await post("/sign-up/email", { email, password, name: "Person" });
    await settle();
    return response;
  };
  const markVerified = (email: string) => {
    const row = rows.user?.find((candidate) => candidate.email === email);
    if (row) row.emailVerified = true;
  };
  const userOf = (email: string) => rows.user?.find((candidate) => candidate.email === email);
  return {
    auth,
    clock,
    post,
    signUp,
    markVerified,
    userOf,
    sent,
    onFailure,
    queue,
    rows,
    context,
    settle,
  };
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
      vars: { signInUrl: `${ISSUER}/login`, resetPasswordUrl: `${ISSUER}/forgot-password` },
    });
  });

  it("mails an account once a day however often someone signs up with its address", async () => {
    const { signUp, markVerified, credentialEmailKeys } = await issuerWithKeys();
    await signUp("holder@example.test");
    markVerified("holder@example.test");
    await signUp("holder@example.test");
    await signUp("holder@example.test");

    const keys = credentialEmailKeys().filter((key) => key.startsWith("account-exists:"));
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
  });

  it("sends an unconfirmed account a link to choose its password, never a verification link", async () => {
    const { signUp, sent } = await issuer();
    await signUp("pending@example.test");
    sent.length = 0;

    await signUp("pending@example.test");

    expect(sent).toHaveLength(1);
    expect(sent[0]?.template).toBe("account-setup");
    expect(sent.some((mail) => mail.template === "verify-email")).toBe(false);
    const url = String((sent[0]?.vars as { setupUrl: string }).setupUrl);
    expect(url).toContain(`${ISSUER}/api/auth/reset-password/`);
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

describe("an account set up by someone else first", () => {
  async function finishSetup(
    harness: Awaited<ReturnType<typeof issuer>>,
    password: string,
    email: string,
  ) {
    const mail = harness.sent.find(
      (candidate) => candidate.template === "account-setup" && candidate.to === email,
    );
    const url = new URL(String((mail?.vars as { setupUrl: string }).setupUrl));
    const token = url.pathname.split("/").pop() ?? "";
    return harness.post("/reset-password", { token, newPassword: password });
  }

  it("replaces the first password, confirms the address and ends earlier sign-ins", async () => {
    const harness = await issuer();
    const email = "victim@example.test";
    // Someone else signs up with the address first and chooses the password.
    await harness.signUp(email, FIRST_PASSWORD);
    const user = harness.userOf(email);
    const internal = (await harness.context()).internalAdapter;
    await internal.createSession(String(user?.id), false, {});
    expect(harness.rows.session).toHaveLength(1);
    // The real owner signs up with the same address.
    await harness.signUp(email, OWNER_PASSWORD);

    const finished = await finishSetup(harness, OWNER_PASSWORD, email);

    expect(finished.status).toBe(200);
    expect(harness.userOf(email)?.emailVerified).toBe(true);
    expect(harness.rows.session).toHaveLength(0);
    const first = await harness.post("/sign-in/email", { email, password: FIRST_PASSWORD });
    expect(first.status).toBe(401);
    const owner = await harness.post("/sign-in/email", { email, password: OWNER_PASSWORD });
    expect(owner.status).toBe(200);
  });

  it("sends the same choose-a-password link when verification is requested again", async () => {
    const harness = await issuer();
    const email = "victim@example.test";
    await harness.signUp(email, FIRST_PASSWORD);
    harness.sent.length = 0;

    const response = await harness.post("/send-verification-email", { email });
    await harness.settle();

    expect(response.status).toBe(200);
    expect(harness.sent.map((mail) => mail.template)).toEqual(["account-setup"]);
  });

  it("refuses the first sign-up verification link once a choose-a-password link was issued", async () => {
    const harness = await issuer();
    const email = "victim@example.test";
    await harness.signUp(email, FIRST_PASSWORD);
    const original = harness.sent.find((mail) => mail.template === "verify-email");
    harness.clock.now = new Date(Date.now() + 5000);
    await harness.signUp(email, OWNER_PASSWORD);
    expect(harness.sent.some((mail) => mail.template === "account-setup")).toBe(true);

    const response = await harness.auth.handler(
      new Request(String((original?.vars as { verificationUrl: string }).verificationUrl)),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${ISSUER}/forgot-password`);
    expect(harness.userOf(email)?.emailVerified).toBeFalsy();
    const first = await harness.post("/sign-in/email", { email, password: FIRST_PASSWORD });
    expect(first.status).toBe(403);
  });

  it("still accepts the verification link when no choose-a-password link was issued", async () => {
    const harness = await issuer();
    const email = "newcomer@example.test";
    await harness.signUp(email, FIRST_PASSWORD);
    const original = harness.sent.find((mail) => mail.template === "verify-email");

    const response = await harness.auth.handler(
      new Request(String((original?.vars as { verificationUrl: string }).verificationUrl)),
    );

    expect(response.headers.get("location") ?? "").not.toContain("/forgot-password");
    expect(harness.userOf(email)?.emailVerified).toBe(true);
  });

  it("mails again once the earlier choose-a-password link has run out, not before", async () => {
    const harness = await issuer();
    const email = "victim@example.test";
    harness.clock.now = new Date("2026-12-04T10:10:00.000Z");
    await harness.signUp(email, FIRST_PASSWORD);
    await harness.signUp(email, OWNER_PASSWORD);
    harness.clock.now = new Date("2026-12-04T10:30:00.000Z");
    await harness.signUp(email, OWNER_PASSWORD);
    harness.clock.now = new Date("2026-12-04T11:20:00.000Z");
    await harness.signUp(email, OWNER_PASSWORD);

    const keys = harness.sent
      .filter((mail) => mail.template === "account-setup")
      .map((mail) => mail.idempotencyKey);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("gives a signed-in person with an unconfirmed address the plain verification link", async () => {
    const harness = await issuer();
    const email = "member@example.test";
    await harness.signUp(email, FIRST_PASSWORD);
    harness.markVerified(email);
    const signedIn = await harness.post("/sign-in/email", { email, password: FIRST_PASSWORD });
    const cookie = signedIn.headers
      .getSetCookie()
      .map((line) => line.split(";", 1)[0])
      .join("; ");
    const row = harness.userOf(email);
    if (row) row.emailVerified = false;
    harness.sent.length = 0;

    await harness.auth.handler(
      new Request(`${ISSUER}/api/auth/send-verification-email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ISSUER, cookie },
        body: JSON.stringify({ email }),
      }),
    );
    await harness.settle();

    expect(harness.sent.map((mail) => mail.template)).toEqual(["verify-email"]);
  });

  it("does not mail an address that has no account, or one already confirmed", async () => {
    const harness = await issuer();
    await harness.signUp("holder@example.test");
    harness.markVerified("holder@example.test");
    harness.sent.length = 0;

    const nobody = await harness.post("/send-verification-email", { email: "nobody@example.test" });
    const confirmed = await harness.post("/send-verification-email", {
      email: "holder@example.test",
    });
    await harness.settle();

    expect(nobody.status).toBe(confirmed.status);
    expect(harness.sent).toEqual([]);
  });
});

/** The same issuer, recording the idempotency key of every email. */
async function issuerWithKeys() {
  const harness = await issuer();
  return {
    ...harness,
    credentialEmailKeys: () =>
      harness.sent.map((mail) => `${mail.template}:${mail.idempotencyKey.split(":")[1]}`),
  };
}
