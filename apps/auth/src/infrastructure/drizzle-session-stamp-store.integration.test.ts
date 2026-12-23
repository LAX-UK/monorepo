import { randomUUID } from "node:crypto";
import {
  stampLastPasswordAuthFromSignInResponse,
  stampMfaCompletedFromResponse,
  stampPasskeyAuthFromResponse,
  stampSocialAuthFromResponse,
} from "@auction/auth";
import { createDrizzleSessionStampStore, createIdentityDb } from "@auction/identity-db";
import { session, user } from "@auction/identity-db/schema";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DATABASE_URL = process.env.DATABASE_URL;
const run = randomUUID().slice(0, 8);
const USER_ID = `stamp-${run}-user`;

/**
 * A real Better Auth sign-up answer: its `Set-Cookie` carries the signed session cookie
 * (`<token>.<signature>`), and the library's own store holds the token the database row must have.
 */
async function realSignInResponse(): Promise<{ response: Response; token: string }> {
  const rows: Record<string, Record<string, unknown>[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const auth = betterAuth({
    database: memoryAdapter(rows),
    secret: "stamp-store-test-secret-that-is-long-enough",
    baseURL: "https://auth.test",
    emailAndPassword: { enabled: true },
  });
  const response = await auth.api.signUpEmail({
    body: { email: `${USER_ID}@example.test`, password: "a-password-123", name: "Stamp" },
    asResponse: true,
  });
  const token = String(rows.session?.[0]?.token ?? "");
  return { response, token };
}

describe.skipIf(!DATABASE_URL)("session stamps against Postgres and a real signed cookie", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
  const store = db ? createDrizzleSessionStampStore(db) : undefined;

  async function clear() {
    await db?.delete(session).where(eq(session.userId, USER_ID));
    await db?.delete(user).where(eq(user.id, USER_ID));
  }

  async function seedSession(token: string): Promise<string> {
    const id = `stamp-${run}-session`;
    const now = new Date();
    await db?.insert(session).values({
      id,
      token,
      userId: USER_ID,
      expiresAt: new Date(now.getTime() + 86_400_000),
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }

  async function row(id: string) {
    const [found] = (await db?.select().from(session).where(eq(session.id, id))) ?? [];
    return found;
  }

  beforeAll(async () => {
    await clear();
    const now = new Date();
    await db?.insert(user).values({
      id: USER_ID,
      name: USER_ID,
      email: `${USER_ID}@example.test`,
      createdAt: now,
      updatedAt: now,
    });
  });
  afterAll(clear);

  async function signedIn() {
    await db?.delete(session).where(eq(session.userId, USER_ID));
    const { response, token } = await realSignInResponse();
    // The cookie really is signed: the value is not the token the row holds.
    expect(response.headers.getSetCookie().join(";")).toContain(`session_token=${token}.`);
    return { response, id: await seedSession(token) };
  }

  it("records the password sign-in on the row the cookie names", async () => {
    const { response, id } = await signedIn();
    if (!store) return;

    await stampLastPasswordAuthFromSignInResponse(store, response);

    const stamped = await row(id);
    expect(stamped?.lastPasswordAuthAt).toBeInstanceOf(Date);
    expect(stamped?.amr).toEqual(["password"]);
  });

  it("records two-step completion on the row the cookie names", async () => {
    const { response, id } = await signedIn();
    if (!store) return;

    await stampMfaCompletedFromResponse(store, response);

    expect((await row(id))?.mfaCompletedAt).toBeInstanceOf(Date);
  });

  it("records a provider sign-in on the row the cookie names", async () => {
    const { response, id } = await signedIn();
    if (!store) return;

    await stampSocialAuthFromResponse(store, response);

    const stamped = await row(id);
    expect(stamped?.socialAuthAt).toBeInstanceOf(Date);
    expect(stamped?.amr).toEqual(["provider"]);
  });

  it("records a passkey sign-in as two-step on the row the cookie names", async () => {
    const { response, id } = await signedIn();
    if (!store) return;

    await stampPasskeyAuthFromResponse(store, response);

    const stamped = await row(id);
    expect(stamped?.mfaCompletedAt).toBeInstanceOf(Date);
    expect(stamped?.amr).toEqual(["passkey"]);
  });
});
