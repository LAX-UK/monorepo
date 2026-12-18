import { APIError, getIp } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";
import { TRUSTED_CLIENT_IP_HEADER } from "./client-ip-headers.js";
import type { AuthDatabase } from "./phone-number-plugin.js";
import type { AccountLinkReader, AuthPorts, PhoneNumberStore } from "./ports/index.js";
import {
  assertCanUnlinkAccount,
  createAuth,
  createSocialProviders,
  shouldBlockLastAccountUnlink,
  shouldNotifySocialAccountLinked,
} from "./server.js";

function mockAuthDatabase(): AuthDatabase {
  const adapter = {
    transaction: vi.fn(async (callback: (tx: unknown) => Promise<void>) => callback(adapter)),
  };
  return (() => adapter) as AuthDatabase;
}

function mockAccountLinkReader(options: {
  accountRows: number;
  emailVerified: boolean | null;
}): AccountLinkReader {
  return {
    countAccountsForUser: vi.fn().mockResolvedValue(options.accountRows),
    isEmailVerified: vi.fn().mockResolvedValue(options.emailVerified),
    findUserEmailProfile: vi.fn(),
  };
}

function mockPhoneNumberStore(): PhoneNumberStore {
  return {
    purgeExpiredVerifications: vi.fn(async () => undefined),
    findPhoneNumber: vi.fn(async () => null),
    resetPhoneVerifiedIfNumberChanged: vi.fn(async () => undefined),
  };
}

function mockAuthPorts(overrides?: Partial<AuthPorts>): AuthPorts {
  return {
    consentStore: { upsert: vi.fn(async (input) => input) },
    jwksStore: {
      getJwks: vi.fn(async () => []),
      getActiveSigningJwk: vi.fn(async () => null),
      createJwk: vi.fn(async (data) => ({ id: "kid-1", ...data })),
      getPublicJwks: vi.fn(async () => ({ keys: [] })),
      markKeyRetired: vi.fn(async () => undefined),
    },
    sessionStampStore: {
      stampPasswordAuth: vi.fn(async () => undefined),
      stampMfaCompleted: vi.fn(async () => undefined),
      stampSocialAuth: vi.fn(async () => undefined),
      stampPasskeyAuth: vi.fn(async () => undefined),
    },
    subjectStatusReader: { isDisabledOrMerged: vi.fn(async () => false) },
    accountLinkReader: mockAccountLinkReader({ accountRows: 0, emailVerified: true }),
    phoneNumberStore: mockPhoneNumberStore(),
    twoFactorPolicyStore: {
      readSubjectPolicyInputs: vi.fn(async () => ({ markers: [], policies: [] })),
      readPolicy: vi.fn(async () => null),
      writePolicy: vi.fn(),
      countCoverage: vi.fn(async () => ({ members: 0, enrolled: 0 })),
      readTwoFactorEnabled: vi.fn(async () => new Map()),
      readLastSignIn: vi.fn(async () => new Map()),
    },
    email: undefined,
    sms: undefined,
    events: undefined,
    ...overrides,
  };
}

describe("createAuth", () => {
  it("returns 404 for disabled phone sign-in endpoints", async () => {
    const auth = createAuth({
      database: mockAuthDatabase(),
      ports: mockAuthPorts(),
      secret: "test-secret-that-is-long-enough",
      baseURL: "http://localhost:3001",
      issuerURL: "http://localhost:3001",
      trustedOrigins: ["http://localhost:3001"],
    });
    const response = await auth.handler(
      new Request("http://localhost:3001/api/auth/sign-in/phone-number", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
        },
        body: JSON.stringify({ phoneNumber: "+14155550100", password: "x" }),
      }),
    );
    expect(response.status).toBe(404);
  });

  it.each(["/phone-number/send-otp", "/phone-number/verify"])(
    "returns 404 for the legacy phone endpoint %s, even with a session cookie",
    async (path) => {
      const auth = createAuth({
        database: mockAuthDatabase(),
        ports: mockAuthPorts(),
        secret: "test-secret-that-is-long-enough",
        baseURL: "http://localhost:3001",
        issuerURL: "http://localhost:3001",
        trustedOrigins: ["http://localhost:3001"],
      });
      const response = await auth.handler(
        new Request(`http://localhost:3001/api/auth${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3001",
            cookie: "__Secure-better-auth.session_token=stale",
          },
          body: JSON.stringify({ phoneNumber: "+14155550100", code: "123456" }),
        }),
      );
      expect(response.status).toBe(404);
    },
  );

  it.each(["/revoke-session", "/revoke-other-sessions", "/revoke-sessions", "/change-password"])(
    "returns 404 for the unused session and password endpoint %s",
    async (path) => {
      const auth = createAuth({
        database: mockAuthDatabase(),
        ports: mockAuthPorts(),
        secret: "test-secret-that-is-long-enough",
        baseURL: "http://localhost:3001",
        issuerURL: "http://localhost:3001",
        trustedOrigins: ["http://localhost:3001"],
      });
      const response = await auth.handler(
        new Request(`http://localhost:3001/api/auth${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3001",
            cookie: "__Secure-better-auth.session_token=stale",
          },
          body: JSON.stringify({ currentPassword: "a", newPassword: "b" }),
        }),
      );
      expect(response.status).toBe(404);
    },
  );

  it("boots when Apple Sign-In is feature-flagged off", () => {
    expect(() =>
      createAuth({
        database: mockAuthDatabase(),
        ports: mockAuthPorts(),
        secret: "test-secret-that-is-long-enough",
        baseURL: "http://localhost:3001",
        issuerURL: "http://localhost:3001",
        appleClientId: undefined,
        appleClientSecret: undefined,
      }),
    ).not.toThrow();
  });

  it("boots with host-only issuer cookies", () => {
    expect(() =>
      createAuth({
        database: mockAuthDatabase(),
        ports: mockAuthPorts(),
        secret: "test-secret-that-is-long-enough",
        baseURL: "https://auth.example.com",
      }),
    ).not.toThrow();
  });

  it("names its cookies `better-auth.*` unless an environment cookie name prefix is set", async () => {
    const build = async () =>
      (
        await createAuth({
          database: mockAuthDatabase(),
          ports: mockAuthPorts(),
          secret: "test-secret-that-is-long-enough",
          baseURL: "https://auth.example.com",
        }).$context
      ).createAuthCookie("session_token").name;

    expect(await build()).toBe("__Secure-better-auth.session_token");
    vi.stubEnv("COOKIE_NAME_PREFIX", "lax-test-");
    try {
      expect(await build()).toBe("__Secure-lax-test-better-auth.session_token");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("disables Better Auth's per-process rate limiter", async () => {
    const auth = createAuth({
      database: mockAuthDatabase(),
      ports: mockAuthPorts(),
      secret: "test-secret-that-is-long-enough",
      baseURL: "https://auth.example.com",
    });

    expect((await auth.$context).rateLimit.enabled).toBe(false);
  });

  it("records a session's address from the resolved header, never a forwarding header", async () => {
    const auth = createAuth({
      database: mockAuthDatabase(),
      ports: mockAuthPorts(),
      secret: "test-secret-that-is-long-enough",
      baseURL: "https://auth.example.com",
    });
    const { options } = await auth.$context;

    const forged = new Headers({
      "x-forwarded-for": "192.0.2.66",
      "cf-connecting-ip": "192.0.2.67",
      "do-connecting-ip": "192.0.2.68",
      [TRUSTED_CLIENT_IP_HEADER]: "198.51.100.20",
    });
    expect(getIp(forged, options)).toBe("198.51.100.20");

    const unresolved = new Headers({ "x-forwarded-for": "192.0.2.66" });
    expect(getIp(unresolved, options)).not.toBe("192.0.2.66");
  });

  it("rejects credential writes from an untrusted browser origin", async () => {
    const auth = createAuth({
      database: mockAuthDatabase(),
      ports: mockAuthPorts(),
      secret: "test-secret-that-is-long-enough",
      baseURL: "https://auth.example.com",
      trustedOrigins: ["https://web.example.com"],
    });
    // Better Auth disables origin checks under NODE_ENV=test; force the production branch.
    (await auth.$context).skipOriginCheck = false;

    const response = await auth.handler(
      new Request("https://auth.example.com/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "better-auth.session_token=attacker-session",
          origin: "https://attacker.example.com",
        },
        body: JSON.stringify({ email: "user@example.com", password: "password" }),
      }),
    );

    expect(response.status).toBe(403);
  });

  it("registers Google and Apple providers when credentials are configured", () => {
    expect(
      createSocialProviders({
        googleClientId: "google-client-id",
        googleClientSecret: "google-client-secret",
        appleClientId: "apple-client-id",
        appleClientSecret: "apple-client-secret",
      }),
    ).toEqual({
      google: {
        clientId: "google-client-id",
        clientSecret: "google-client-secret",
      },
      apple: {
        clientId: "apple-client-id",
        clientSecret: "apple-client-secret",
      },
    });
  });
});

describe("shouldNotifySocialAccountLinked", () => {
  it("returns false when account is created with the user (social sign-up)", () => {
    const createdAt = new Date("2026-01-01T12:00:00.000Z");
    expect(
      shouldNotifySocialAccountLinked({
        userCreatedAt: createdAt,
        accountCreatedAt: createdAt,
      }),
    ).toBe(false);
  });

  it("returns true when the user existed before the social account row (link action)", () => {
    expect(
      shouldNotifySocialAccountLinked({
        userCreatedAt: "2026-01-01T12:00:00.000Z",
        accountCreatedAt: "2026-06-01T12:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("returns false when the account predates the user (invalid timestamps)", () => {
    expect(
      shouldNotifySocialAccountLinked({
        userCreatedAt: "2026-06-01T12:00:00.000Z",
        accountCreatedAt: "2026-01-01T12:00:00.000Z",
      }),
    ).toBe(false);
  });
});

describe("shouldBlockLastAccountUnlink", () => {
  it("does not block when multiple account rows remain", async () => {
    expect(
      await shouldBlockLastAccountUnlink({
        accounts: mockAccountLinkReader({ accountRows: 2, emailVerified: false }),
        userId: "u1",
        accountRowsForUser: 2,
      }),
    ).toBe(false);
  });

  it("blocks last account row removal when email is not verified", async () => {
    expect(
      await shouldBlockLastAccountUnlink({
        accounts: mockAccountLinkReader({ accountRows: 1, emailVerified: false }),
        userId: "u1",
        accountRowsForUser: 1,
      }),
    ).toBe(true);
  });

  it("allows last account row removal when email is verified (magic link remains)", async () => {
    expect(
      await shouldBlockLastAccountUnlink({
        accounts: mockAccountLinkReader({ accountRows: 1, emailVerified: true }),
        userId: "u1",
        accountRowsForUser: 1,
      }),
    ).toBe(false);
  });
});

describe("assertCanUnlinkAccount (delete.before guard)", () => {
  it("throws a FAILED_TO_UNLINK_LAST_ACCOUNT APIError for the last method of an unverified user", async () => {
    const accounts = mockAccountLinkReader({ accountRows: 1, emailVerified: false });

    await expect(assertCanUnlinkAccount({ accounts, userId: "u1" })).rejects.toBeInstanceOf(
      APIError,
    );
    await expect(assertCanUnlinkAccount({ accounts, userId: "u1" })).rejects.toMatchObject({
      body: { code: "FAILED_TO_UNLINK_LAST_ACCOUNT" },
    });
  });

  it("resolves (allows unlink) when another account row remains", async () => {
    const accounts = mockAccountLinkReader({ accountRows: 2, emailVerified: false });

    await expect(assertCanUnlinkAccount({ accounts, userId: "u1" })).resolves.toBeUndefined();
  });

  it("resolves for the last account row when email is verified (magic link remains)", async () => {
    const accounts = mockAccountLinkReader({ accountRows: 1, emailVerified: true });

    await expect(assertCanUnlinkAccount({ accounts, userId: "u1" })).resolves.toBeUndefined();
  });
});
