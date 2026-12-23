import { randomBytes, randomUUID } from "node:crypto";
import { type Auth, type AuthPorts, createAuth, createEnvelopeCrypto } from "@auction/auth";
import { AUTH_ROUTE_PATH } from "@auction/identity-contracts";
import { createIdentityAuthPorts, createIdentityDb } from "@auction/identity-db";
import { account, twoFactor, user, verification } from "@auction/identity-db/schema";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { buildDrizzleDatabase } from "./build-drizzle-database.js";

/**
 * Recovery (backup) codes with the production adapter stack: the real `createAuth` over
 * `buildDrizzleDatabase(db, envelope)` against migrated Postgres, so the two-step secret and the
 * backup codes are sealed at rest. Better Auth uses a code up with a compare-and-swap on the
 * stored codes; a code must work once and never again, and the stored values must stay sealed.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const BASE_URL = "http://localhost:3001";
const PASSWORD = `Pw-${randomUUID()}`;

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

function postJson(auth: Auth, path: string, body: unknown, cookie?: string): Promise<Response> {
  return auth.handler(
    new Request(`${BASE_URL}${AUTH_ROUTE_PATH}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE_URL,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

describe.skipIf(!DATABASE_URL)("backup codes with the at-rest envelope", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (!db || createdUserIds.length === 0) return;
    await db.delete(verification).where(inArray(verification.value, createdUserIds));
    await db.delete(user).where(inArray(user.id, createdUserIds));
  });

  function harness() {
    if (!db) throw new Error("DATABASE_URL is required");
    const resetLinks: string[] = [];
    const ports: AuthPorts = {
      ...createIdentityAuthPorts(db),
      email: undefined,
      securityNotices: { notify: async () => undefined },
      sms: undefined,
      events: undefined,
      credentialEmail: {
        send: async (input) => {
          resetLinks.push(String(input.vars.resetLink));
        },
      },
    };
    const auth = createAuth({
      database: buildDrizzleDatabase(db, createEnvelopeCrypto(randomBytes(32))),
      ports,
      secret: "backup-code-at-rest-test-secret-0123456789",
      baseURL: BASE_URL,
      issuerURL: BASE_URL,
      allowInsecureCookies: true,
    });
    return { auth, resetLinks };
  }

  /** A person with a password, signed in; returns their id, email and session cookie. */
  async function signedInPerson(h: ReturnType<typeof harness>) {
    if (!db) throw new Error("DATABASE_URL is required");
    const id = randomUUID();
    const email = `backup-code-${id}@example.test`;
    const now = new Date();
    createdUserIds.push(id);
    await db.insert(user).values({
      id,
      name: "Backup Code Person",
      email,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(account).values({
      id: randomUUID(),
      accountId: `google-${id}`,
      providerId: "google",
      userId: id,
      createdAt: now,
      updatedAt: now,
    });
    await h.auth.api.requestPasswordReset({
      body: { email, redirectTo: `${BASE_URL}/reset-password` },
    });
    const token = new URL(h.resetLinks.at(-1) ?? "").pathname.split("/").pop();
    const reset = await postJson(h.auth, "/reset-password", { newPassword: PASSWORD, token });
    expect(reset.status).toBe(200);
    const signIn = await postJson(h.auth, "/sign-in/email", { email, password: PASSWORD });
    expect(signIn.status).toBe(200);
    return { id, email, cookie: cookieHeader(signIn) };
  }

  /** Enrols an authenticator; returns the backup codes Better Auth issued. */
  async function enrol(h: ReturnType<typeof harness>, cookie: string): Promise<string[]> {
    const enable = await postJson(h.auth, "/two-factor/enable", { password: PASSWORD }, cookie);
    expect(enable.status).toBe(200);
    const { totpURI, backupCodes } = (await enable.json()) as {
      totpURI: string;
      backupCodes: string[];
    };
    const secret = new TextDecoder().decode(
      base32.decode(new URL(totpURI).searchParams.get("secret") ?? ""),
    );
    const verify = await postJson(
      h.auth,
      "/two-factor/verify-totp",
      { code: await createOTP(secret).totp() },
      cookie,
    );
    expect(verify.status).toBe(200);
    expect(backupCodes.length).toBeGreaterThan(1);
    return backupCodes;
  }

  /** Signs in with the password; returns the cookie for the pending second step. */
  async function signInAgain(h: ReturnType<typeof harness>, email: string): Promise<string> {
    const signIn = await postJson(h.auth, "/sign-in/email", { email, password: PASSWORD });
    expect(signIn.status).toBe(200);
    expect(await signIn.json()).toMatchObject({ twoFactorRedirect: true });
    return cookieHeader(signIn);
  }

  async function storedTwoFactor(userId: string) {
    if (!db) throw new Error("DATABASE_URL is required");
    const [row] = await db.select().from(twoFactor).where(eq(twoFactor.userId, userId));
    if (!row) throw new Error("no two_factor row");
    return row;
  }

  it("signs in with a backup code once, and refuses the same code afterwards", async () => {
    const h = harness();
    const person = await signedInPerson(h);
    const [code, other] = await enrol(h, person.cookie);
    if (!code || !other) throw new Error("no backup codes");

    const before = await storedTwoFactor(person.id);
    expect(before.backupCodes).toMatch(/^v1:/);
    expect(before.secret).toMatch(/^v1:/);
    expect(before.backupCodes).not.toContain(code);

    const first = await postJson(
      h.auth,
      "/two-factor/verify-backup-code",
      { code },
      await signInAgain(h, person.email),
    );
    expect(first.status).toBe(200);
    expect(cookieHeader(first)).toContain("session_token");

    const after = await storedTwoFactor(person.id);
    expect(after.backupCodes).toMatch(/^v1:/);
    expect(after.backupCodes).not.toBe(before.backupCodes);
    expect(after.backupCodes).not.toContain(code);
    expect(after.secret).toBe(before.secret);

    const reused = await postJson(
      h.auth,
      "/two-factor/verify-backup-code",
      { code },
      await signInAgain(h, person.email),
    );
    expect(reused.status).toBe(401);
    expect(cookieHeader(reused)).not.toContain("session_token=");

    const next = await postJson(
      h.auth,
      "/two-factor/verify-backup-code",
      { code: other },
      await signInAgain(h, person.email),
    );
    expect(next.status).toBe(200);
  });
  it(
    "gives exactly one session when one code is used twice at the same time",
    { timeout: 60_000 },
    async () => {
      const h = harness();
      for (let run = 0; run < 8; run++) {
        const person = await signedInPerson(h);
        const [code] = await enrol(h, person.cookie);
        if (!code) throw new Error("no backup codes");
        const pending = await Promise.all([
          signInAgain(h, person.email),
          signInAgain(h, person.email),
        ]);
        const responses = await Promise.all(
          pending.map((cookie) =>
            postJson(h.auth, "/two-factor/verify-backup-code", { code }, cookie),
          ),
        );
        expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
      }
    },
  );
});
