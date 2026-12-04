import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthEndpoint } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TRUST_DEVICE_IDENTIFIER_PREFIX } from "../trusted-device.js";
import { withCappedTrustRenewal } from "./capped-trust-renewal.js";

const ISSUER = "http://localhost:3003";
const PASSWORD = "correct-horse-battery-staple-32";
const DAY_MS = 24 * 60 * 60 * 1000;

type Rows = Record<string, Record<string, unknown>[]>;

/** Hands the browser a trust cookie the way the plugin does after a correct code, with a chosen end date. */
const grantTrustForTest = {
  id: "grant-trust-for-test",
  endpoints: {
    grantTrust: createAuthEndpoint(
      "/test/grant-trust",
      {
        method: "POST",
        body: z.object({ userId: z.string(), expiresAt: z.string() }),
      },
      async (ctx) => {
        const identifier = `${TRUST_DEVICE_IDENTIFIER_PREFIX}seed-${ctx.body.expiresAt}`;
        const { createHMAC } = await import("@better-auth/utils/hmac");
        const token = await createHMAC("SHA-256", "base64urlnopad").sign(
          ctx.context.secret,
          `${ctx.body.userId}!${identifier}`,
        );
        await ctx.context.internalAdapter.createVerificationValue({
          identifier,
          value: ctx.body.userId,
          expiresAt: new Date(ctx.body.expiresAt),
        });
        const cookie = ctx.context.createAuthCookie("trust_device", { maxAge: 30 * 86_400 });
        await ctx.setSignedCookie(
          cookie.name,
          `${token}!${identifier}`,
          ctx.context.secret,
          cookie.attributes,
        );
        return ctx.json({ identifier });
      },
    ),
  },
};

async function issuer() {
  const rows: Rows = { user: [], session: [], account: [], verification: [], twoFactor: [] };
  const auth = betterAuth({
    secret: "test-secret-that-is-long-enough",
    baseURL: ISSUER,
    trustedOrigins: [ISSUER],
    database: memoryAdapter(rows),
    emailAndPassword: { enabled: true },
    plugins: [withCappedTrustRenewal(twoFactor({ issuer: "Test" })), grantTrustForTest],
  });
  const context = await auth.$context;
  const post = (path: string, body: unknown, cookie = "") =>
    auth.handler(
      new Request(`${ISSUER}/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ISSUER,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  const signUp = await post("/sign-up/email", {
    email: "person@example.test",
    password: PASSWORD,
    name: "Person",
  });
  const userId = ((await signUp.json()) as { user: { id: string } }).user.id;
  await context.adapter.update({
    model: "user",
    where: [{ field: "id", value: userId }],
    update: { twoFactorEnabled: true },
  });
  return { post, rows, userId };
}

function trustCookieOf(response: Response): { header: string; maxAge: number } | null {
  const line = response.headers.getSetCookie().find((value) => value.includes("trust_device="));
  if (!line) return null;
  const [pair] = line.split(";", 1);
  const maxAge = /Max-Age=(\d+)/i.exec(line)?.[1];
  return { header: pair ?? "", maxAge: Number(maxAge ?? Number.NaN) };
}

const trustRows = (rows: Rows) =>
  rows.verification.filter((row) => String(row.identifier).startsWith("trust-device-"));

describe("withCappedTrustRenewal", () => {
  it("lets a trusted browser sign in without a code and keeps the original end date", async () => {
    const { post, rows, userId } = await issuer();
    const expiresAt = new Date(Date.now() + 10 * DAY_MS);
    const granted = await post("/test/grant-trust", { userId, expiresAt: expiresAt.toISOString() });
    const cookie = trustCookieOf(granted)?.header ?? "";

    const response = await post(
      "/sign-in/email",
      { email: "person@example.test", password: PASSWORD },
      cookie,
    );
    const body = (await response.json()) as { twoFactorRedirect?: boolean };

    expect(response.status).toBe(200);
    expect(body.twoFactorRedirect).toBeUndefined();
    expect(trustRows(rows)).toHaveLength(1);
    expect(trustRows(rows)[0]?.expiresAt).toEqual(expiresAt);
    const renewed = trustCookieOf(response);
    expect(renewed?.header).not.toBe(cookie);
    expect(renewed?.maxAge).toBeLessThanOrEqual(10 * 86_400);
    expect(renewed?.maxAge).toBeGreaterThan(9 * 86_400);
  });

  it("asks for the code once the trust has run out, however recently the browser was used", async () => {
    const { post, rows, userId } = await issuer();
    const expiresAt = new Date(Date.now() - 1000);
    const granted = await post("/test/grant-trust", { userId, expiresAt: expiresAt.toISOString() });
    const cookie = trustCookieOf(granted)?.header ?? "";

    const response = await post(
      "/sign-in/email",
      { email: "person@example.test", password: PASSWORD },
      cookie,
    );
    const body = (await response.json()) as { twoFactorRedirect?: boolean };

    expect(body.twoFactorRedirect).toBe(true);
    expect(trustRows(rows)).toHaveLength(0);
  });

  it("asks for the code when the trust record was ended", async () => {
    const { post, rows, userId } = await issuer();
    const granted = await post("/test/grant-trust", {
      userId,
      expiresAt: new Date(Date.now() + 10 * DAY_MS).toISOString(),
    });
    const cookie = trustCookieOf(granted)?.header ?? "";
    rows.verification = rows.verification.filter(
      (row) => !String(row.identifier).startsWith("trust-device-"),
    );

    const response = await post(
      "/sign-in/email",
      { email: "person@example.test", password: PASSWORD },
      cookie,
    );
    const body = (await response.json()) as { twoFactorRedirect?: boolean };

    expect(body.twoFactorRedirect).toBe(true);
  });

  it("asks for the code when there is no trust cookie", async () => {
    const { post } = await issuer();
    const response = await post("/sign-in/email", {
      email: "person@example.test",
      password: PASSWORD,
    });
    expect(((await response.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBe(
      true,
    );
  });
});
