import { describe, expect, it, vi } from "vitest";
import {
  DURABLE_RETRY_DELAYS_MS,
  DurableSecurityEffects,
} from "../services/durable-security-effects.js";
import { InMemorySecurityEffectOutbox } from "../services/durable-security-effects.test-util.js";
import { createAuthRequestHandler } from "./create-auth-request-handler.js";

const silentLog = () => ({ warn: vi.fn(), error: vi.fn() });

function setup(
  publish = vi.fn(async () => undefined),
  opts: {
    twoFactorEnabled?: boolean;
    response?: () => Response;
    requiredByPolicy?: boolean;
    getSession?: (input: { headers: Headers }) => Promise<unknown>;
    readTwoFactorRequirement?: () => Promise<unknown>;
    sessionSnapshots?: { snapshotOf: (sessionId: string) => Promise<unknown> };
    deviceSessions?: (input: { response: Response; rotatedFrom?: unknown }) => Promise<Response>;
  } = {},
) {
  const log = silentLog();
  const logout = {
    revokeClientSubject: vi.fn(async () => 1),
    revokeIdentitySessions: vi.fn(async () => 1),
    revokeSubject: vi.fn(async () => 1),
    revokeSubjectExceptIdentitySession: vi.fn(async () => 1),
  };
  const revokeOtherSessions = vi.fn(async (_input: { headers: Headers }) => ({ status: true }));
  const auth = {
    handler: vi.fn(async () => opts.response?.() ?? Response.json({ ok: true })),
    api: {
      getSession: vi.fn(
        opts.getSession ??
          (async () => ({
            user: { id: "subject-1", twoFactorEnabled: opts.twoFactorEnabled ?? false },
            session: { id: "session-1" },
          })),
      ),
      revokeOtherSessions,
    },
  };
  const sessionStampStore = {
    stampPasswordAuth: vi.fn(async () => undefined),
    stampMfaCompleted: vi.fn(async () => undefined),
    stampSocialAuth: vi.fn(async () => undefined),
    stampPasskeyAuth: vi.fn(async () => undefined),
  };
  const outbox = new InMemorySecurityEffectOutbox();
  const operations = { removeOtherSessions: vi.fn(async () => ["other"]) };
  const trustedDevices = { revokeAll: vi.fn(async () => 1) };
  const clock = { now: new Date("2026-10-23T12:00:00.000Z") };
  const durable = new DurableSecurityEffects(
    outbox,
    { operations, logout, trustedDevices, events: { publish } } as never,
    log,
    () => clock.now,
  );
  const notices = { notify: vi.fn(async () => undefined) };
  const handler = createAuthRequestHandler({
    issuedCodeGate: async () => null,
    log,
    durable,
    notices,
    sessionStampStore,
    deviceSessions: (opts.deviceSessions ??
      (async ({ response }: { response: Response }) => response)) as never,
    sessionSnapshots: (opts.sessionSnapshots ?? { snapshotOf: async () => null }) as never,
    readTwoFactorRequirement: (opts.readTwoFactorRequirement ??
      (async () => ({
        required: opts.requiredByPolicy ?? false,
        sources: opts.requiredByPolicy ? [{ scope: "staff" as const }] : [],
      }))) as never,
    auth: auth as never,
    oidcSessions: {
      runTokenRequest: vi.fn(async (_code, action) => action()),
      captureAuthorizationSession: vi.fn(async () => undefined),
    } as never,
  });
  const advance = (ms: number) => {
    clock.now = new Date(clock.now.getTime() + ms);
  };
  return {
    auth,
    handler,
    log,
    logout,
    publish,
    revokeOtherSessions,
    sessionStampStore,
    notices,
    outbox,
    operations,
    trustedDevices,
    durable,
    advance,
  };
}

const rotatedSessionResponse = () =>
  Response.json(
    { status: true },
    { headers: { "set-cookie": "better-auth.session_token=rotated-token; Path=/; HttpOnly" } },
  );

describe("two-factor state changes", () => {
  it.each([
    ["disable", "/api/auth/two-factor/disable", true],
    ["first TOTP verification", "/api/auth/two-factor/verify-totp", false],
  ] as const)("revokes other sessions after %s", async (_label, path, twoFactorEnabled) => {
    const { handler, logout, publish, operations, revokeOtherSessions } = setup(undefined, {
      twoFactorEnabled,
      response: rotatedSessionResponse,
    });

    await handler(new Request(`https://auth.test${path}`, { method: "POST" }));

    expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledWith(
      "subject-1",
      "session-1",
    );
    expect(logout.revokeSubject).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledWith({
      type: "user.credential_changed",
      userId: "subject-1",
      changeType: "update",
    });
    // The other browsers are ended by the stored job, never through the library with the cookies
    // of this request.
    expect(operations.removeOtherSessions).toHaveBeenCalledWith("subject-1", "session-1");
    expect(revokeOtherSessions).not.toHaveBeenCalled();
  });

  describe("the record the library replaces", () => {
    const sessionOf = (headers: Headers) =>
      /session_token=rotated-token/.test(headers.get("cookie") ?? "") ? "session-2" : "session-1";
    const bySessionCookie = async ({ headers }: { headers: Headers }) => ({
      user: { id: "subject-1", twoFactorEnabled: true },
      session: { id: sessionOf(headers) },
    });
    const earlier = {
      id: "session-1",
      userId: "subject-1",
      signedInAt: new Date("2026-10-01T00:00:00.000Z"),
      previousSids: ["session-0"],
    };
    const disable = () =>
      new Request("https://auth.test/api/auth/two-factor/disable", {
        method: "POST",
        headers: { cookie: "better-auth.session_token=old-token" },
      });

    it("is read before the library deletes it, and handed to the take-over", async () => {
      const order: string[] = [];
      const snapshotOf = vi.fn(async () => {
        order.push("snapshot");
        return earlier;
      });
      const deviceSessions = vi.fn(async ({ response }: { response: Response }) => {
        order.push("takeover");
        return response;
      });
      const { auth, handler } = setup(undefined, {
        getSession: bySessionCookie,
        response: rotatedSessionResponse,
        sessionSnapshots: { snapshotOf },
        deviceSessions,
      });
      auth.handler.mockImplementationOnce(async () => {
        order.push("library");
        return rotatedSessionResponse();
      });

      await handler(disable());

      expect(snapshotOf).toHaveBeenCalledWith("session-1");
      expect(deviceSessions).toHaveBeenCalledWith(
        expect.objectContaining({ rotatedFrom: earlier }),
      );
      expect(order).toEqual(["snapshot", "library", "takeover"]);
    });

    it("keeps this browser's products by the new record's id, after the take-over", async () => {
      const order: string[] = [];
      const { handler, logout, operations } = setup(undefined, {
        getSession: bySessionCookie,
        response: rotatedSessionResponse,
        deviceSessions: async ({ response }) => {
          order.push("takeover");
          return response;
        },
      });
      logout.revokeSubjectExceptIdentitySession.mockImplementation(async () => {
        order.push("revoke");
        return 1;
      });

      await handler(disable());

      expect(order).toEqual(["takeover", "revoke"]);
      expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledWith(
        "subject-1",
        "session-2",
      );
      expect(operations.removeOtherSessions).toHaveBeenCalledWith("subject-1", "session-2");
    });

    it("retries ending the other browsers with the new record's id", async () => {
      const { handler, operations, advance, durable } = setup(undefined, {
        getSession: bySessionCookie,
        response: rotatedSessionResponse,
      });
      operations.removeOtherSessions.mockRejectedValueOnce(new Error("db down"));

      await handler(disable());
      advance(DURABLE_RETRY_DELAYS_MS[0]);
      await durable.drain();

      expect(operations.removeOtherSessions).toHaveBeenCalledTimes(2);
      expect(operations.removeOtherSessions).toHaveBeenLastCalledWith("subject-1", "session-2");
    });

    it("fails closed when the new record cannot be read: every other browser is ended, and it is logged", async () => {
      const { handler, logout, operations, log, publish } = setup(undefined, {
        getSession: async ({ headers }: { headers: Headers }) =>
          sessionOf(headers) === "session-1"
            ? { user: { id: "subject-1", twoFactorEnabled: true }, session: { id: "session-1" } }
            : null,
        response: rotatedSessionResponse,
      });

      await handler(disable());

      // The deleted id is kept, so nothing is left standing but the jobs still run.
      expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledWith(
        "subject-1",
        "session-1",
      );
      expect(operations.removeOtherSessions).toHaveBeenCalledWith("subject-1", "session-1");
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({ type: "user.credential_changed" }),
      );
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "subject-1" }),
        "auth_rotated_session_unreadable",
      );
    });

    it("reads the new record again once before giving up", async () => {
      let reads = 0;
      const { handler, logout } = setup(undefined, {
        getSession: async ({ headers }: { headers: Headers }) => {
          if (sessionOf(headers) === "session-1") {
            return {
              user: { id: "subject-1", twoFactorEnabled: true },
              session: { id: "session-1" },
            };
          }
          reads += 1;
          if (reads === 1) throw new Error("db blip");
          return { user: { id: "subject-1" }, session: { id: "session-2" } };
        },
        response: rotatedSessionResponse,
      });

      await handler(disable());

      expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledWith(
        "subject-1",
        "session-2",
      );
    });

    it.each(["/api/auth/two-factor/verify-totp", "/api/auth/two-factor/verify-otp"])(
      "replaces the record when %s first turns two-step on",
      async (path) => {
        const snapshotOf = vi.fn(async () => earlier);
        const { handler } = setup(undefined, { sessionSnapshots: { snapshotOf } });
        await handler(new Request(`https://auth.test${path}`, { method: "POST" }));
        expect(snapshotOf).toHaveBeenCalledWith("session-1");
      },
    );

    it("changes nothing when the record cannot be read first", async () => {
      const { auth, handler, log } = setup(undefined, {
        getSession: bySessionCookie,
        sessionSnapshots: {
          snapshotOf: async () => {
            throw new Error("db down");
          },
        },
      });

      const response = await handler(disable());

      expect(response.status).toBe(503);
      expect(auth.handler).not.toHaveBeenCalled();
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/api/auth/two-factor/disable" }),
        "auth_session_snapshot_failed",
      );
    });

    it("is not read for a request that does not replace the record", async () => {
      const snapshotOf = vi.fn(async () => earlier);
      const { handler } = setup(undefined, {
        twoFactorEnabled: true,
        sessionSnapshots: { snapshotOf },
      });

      await handler(
        new Request("https://auth.test/api/auth/two-factor/verify-totp", { method: "POST" }),
      );

      expect(snapshotOf).not.toHaveBeenCalled();
    });
  });

  it("leaves sessions alone for step-up TOTP when 2FA is already enabled", async () => {
    const { handler, logout, revokeOtherSessions } = setup(undefined, {
      twoFactorEnabled: true,
      response: rotatedSessionResponse,
    });

    await handler(
      new Request("https://auth.test/api/auth/two-factor/verify-totp", { method: "POST" }),
    );

    expect(logout.revokeSubjectExceptIdentitySession).not.toHaveBeenCalled();
    expect(revokeOtherSessions).not.toHaveBeenCalled();
  });

  it("does not revoke when verification fails", async () => {
    const { handler, logout } = setup(undefined, {
      response: () => Response.json({ code: "INVALID_CODE" }, { status: 401 }),
    });

    await handler(
      new Request("https://auth.test/api/auth/two-factor/verify-totp", { method: "POST" }),
    );

    expect(logout.revokeSubjectExceptIdentitySession).not.toHaveBeenCalled();
  });
});

describe("auth request lifecycle ordering", () => {
  it("records password changes and dispatches logout", async () => {
    const { handler, logout, publish } = setup();

    await expect(
      handler(new Request("https://auth.test/api/auth/change-password", { method: "POST" })),
    ).resolves.toMatchObject({ status: 200 });

    expect(publish).toHaveBeenCalledWith({
      type: "user.credential_changed",
      userId: "subject-1",
      changeType: "update",
    });
    expect(logout.revokeSubject).toHaveBeenCalledWith("subject-1");
  });

  it("still ends the session and answers success when event publication fails", async () => {
    const publish = vi.fn().mockRejectedValue(new Error("outbox unavailable"));
    const { handler, logout, outbox } = setup(publish);

    const response = await handler(
      new Request("https://auth.test/api/auth/sign-out", { method: "POST" }),
    );

    expect(response.status).toBe(200);
    expect(logout.revokeIdentitySessions).toHaveBeenCalledWith(["session-1"]);
    expect(outbox.rows.map((row) => row.job.kind)).toEqual(["publish_session_revoked"]);
  });

  it("binds authorization codes using the response session and bypasses cookie cache", async () => {
    const captureAuthorizationSession = vi.fn(async () => undefined);
    const getSession = vi.fn(async () => ({
      user: { id: "subject-2" },
      session: { id: "session-2" },
    }));
    const auth = {
      handler: vi.fn(async () =>
        Response.json(
          { redirectURI: "https://shop.example/auth/callback?code=issued-code" },
          {
            headers: {
              "set-cookie":
                "better-auth.session_token=new-token; Path=/; HttpOnly, better-auth.session_data=stale; Path=/",
            },
          },
        ),
      ),
      api: { getSession },
    };
    const handler = createAuthRequestHandler({
      issuedCodeGate: async () => null,
      log: silentLog(),
      durable: { settle: vi.fn(async () => undefined) },
      notices: { notify: vi.fn(async () => undefined) },
      sessionStampStore: {} as never,
      deviceSessions: async ({ response }) => response,
      sessionSnapshots: { snapshotOf: async () => null },
      readTwoFactorRequirement: vi.fn(async () => ({ required: false, sources: [] })),
      auth: auth as never,
      oidcSessions: {
        runTokenRequest: vi.fn(async (_code, action) => action()),
        captureAuthorizationSession,
      } as never,
    });

    await handler(
      new Request("https://auth.test/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          cookie:
            "better-auth.session_token=old-token; better-auth.session_data=deleted-session-cache",
        },
      }),
    );

    expect(getSession).toHaveBeenCalledWith(
      expect.objectContaining({
        query: { disableCookieCache: true, disableRefresh: true },
        headers: expect.any(Headers),
      }),
    );
    type GetSessionInput = { headers: Headers; query?: { disableCookieCache?: boolean } };
    const getSessionInput = (getSession.mock.calls as unknown as [GetSessionInput][])[0]?.[0];
    expect(getSessionInput).toBeDefined();
    const headers = getSessionInput?.headers;
    if (!headers) throw new Error("expected getSession headers");
    expect(headers.get("cookie")).toContain("better-auth.session_token=new-token");
    expect(headers.get("cookie")).not.toContain("session_data");
    expect(captureAuthorizationSession).toHaveBeenCalledWith(expect.any(Response), "session-2");
  });

  it("expires session_data when sign-out clears session_token", async () => {
    const auth = {
      handler: vi.fn(
        async () =>
          new Response(null, {
            status: 200,
            headers: {
              "set-cookie": "better-auth.session_token=; Max-Age=0; Path=/; HttpOnly",
            },
          }),
      ),
      api: {
        getSession: vi.fn(async () => ({
          user: { id: "subject-1" },
          session: { id: "session-1" },
        })),
      },
    };
    const handler = createAuthRequestHandler({
      issuedCodeGate: async () => null,
      log: silentLog(),
      durable: { settle: vi.fn(async () => undefined) },
      notices: { notify: vi.fn(async () => undefined) },
      sessionStampStore: {} as never,
      deviceSessions: async ({ response }) => response,
      sessionSnapshots: { snapshotOf: async () => null },
      readTwoFactorRequirement: vi.fn(async () => ({ required: false, sources: [] })),
      auth: auth as never,
      oidcSessions: {
        runTokenRequest: vi.fn(async (_code, action) => action()),
        captureAuthorizationSession: vi.fn(),
      } as never,
    });

    const response = await handler(
      new Request("https://auth.test/api/auth/sign-out", { method: "POST" }),
    );
    const cookies = response.headers.getSetCookie?.() ?? [];
    expect(cookies.some((c) => c.startsWith("better-auth.session_data=; Max-Age=0"))).toBe(true);
  });
});

describe("two-factor policy", () => {
  it("refuses to turn off two-step verification while a policy requires it", async () => {
    const { auth, handler, logout } = setup(undefined, {
      twoFactorEnabled: true,
      requiredByPolicy: true,
    });

    const response = await handler(
      new Request("https://auth.test/api/auth/two-factor/disable", { method: "POST" }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "TWO_FACTOR_REQUIRED_BY_POLICY",
    });
    expect(auth.handler).not.toHaveBeenCalled();
    expect(logout.revokeSubjectExceptIdentitySession).not.toHaveBeenCalled();
  });

  it("stamps social sign-in on the session created by an OAuth callback", async () => {
    const { handler, sessionStampStore } = setup(undefined, {
      response: () =>
        new Response(null, {
          status: 302,
          headers: {
            location: "https://auth.test/api/auth/oauth2/authorize?client_id=shop",
            "set-cookie": "better-auth.session_token=social-token; Path=/; HttpOnly",
          },
        }),
    });

    await handler(new Request("https://auth.test/api/auth/callback/google?code=provider-code"));

    expect(sessionStampStore.stampSocialAuth).toHaveBeenCalledWith(
      "social-token",
      expect.any(Date),
    );
  });

  it("does not stamp social sign-in for password sign-in", async () => {
    const { handler, sessionStampStore } = setup(undefined, { response: rotatedSessionResponse });

    await handler(new Request("https://auth.test/api/auth/sign-in/email", { method: "POST" }));

    expect(sessionStampStore.stampSocialAuth).not.toHaveBeenCalled();
  });
});

describe("when a security side effect fails after 2FA changed", () => {
  const enrol = () =>
    new Request("https://auth.test/api/auth/two-factor/verify-totp", { method: "POST" });

  it("returns the successful response and logs the failure with context", async () => {
    const publish = vi.fn().mockRejectedValue(new Error("outbox unavailable"));
    const { handler, log, logout } = setup(publish, { response: rotatedSessionResponse });
    logout.revokeSubjectExceptIdentitySession.mockRejectedValue(new Error("redis down"));

    const response = await handler(enrol());

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("rotated-token");
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        effect: "publish_credential_changed",
        userId: "subject-1",
        errorMessage: "outbox unavailable",
        attempt: 1,
      }),
      "auth_security_effect_failed",
    );
    expect(JSON.stringify(log.error.mock.calls)).not.toContain("rotated-token");
  });

  it("still attempts every effect when one fails", async () => {
    const { handler, logout, operations } = setup(undefined, {
      response: rotatedSessionResponse,
    });
    operations.removeOtherSessions.mockRejectedValue(new Error("db down"));

    await handler(enrol());

    expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed revocation durable and recovers it on a later drain", async () => {
    const { handler, log, logout, outbox, durable, advance } = setup(undefined, {
      response: rotatedSessionResponse,
    });
    logout.revokeSubjectExceptIdentitySession
      .mockRejectedValueOnce(new Error("redis down"))
      .mockResolvedValue(1);

    await handler(enrol());
    expect(outbox.rows.map((row) => row.job.kind)).toEqual(["revoke_tokens_except_session"]);

    advance(DURABLE_RETRY_DELAYS_MS[0]);
    await durable.drain();

    expect(logout.revokeSubjectExceptIdentitySession).toHaveBeenCalledTimes(2);
    expect(outbox.rows).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ effect: "revoke_tokens_except_session", attempt: 2 }),
      "auth_security_effect_recovered",
    );
  });

  it("retries ending other sessions without the request's cookie", async () => {
    const { handler, operations, outbox, durable, advance } = setup(undefined, {
      response: rotatedSessionResponse,
    });
    operations.removeOtherSessions.mockRejectedValueOnce(new Error("db down"));

    await handler(enrol());
    advance(DURABLE_RETRY_DELAYS_MS[0]);
    await durable.drain();

    expect(operations.removeOtherSessions).toHaveBeenCalledWith("subject-1", "session-1");
    expect(outbox.rows).toHaveLength(0);
  });

  it("keeps the session when stamping the MFA claim fails", async () => {
    const { handler, log, sessionStampStore } = setup(undefined, {
      twoFactorEnabled: true,
      response: rotatedSessionResponse,
    });
    sessionStampStore.stampMfaCompleted.mockRejectedValue(new Error("db down"));

    const response = await handler(enrol());

    expect(response.status).toBe(200);
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ effect: "stamp_mfa_completed" }),
      "auth_security_effect_failed",
    );
  });
});

describe("the password behind a two-step sign-in", () => {
  const sessionCookie = `better-auth.session_token=${encodeURIComponent("fresh-token.c2ln")}; Path=/; HttpOnly`;
  // The library expires the pending challenge cookie only when the code answers a password sign-in.
  const signedCodeResponse = () =>
    Response.json(
      { token: "x" },
      {
        headers: [
          ["set-cookie", sessionCookie],
          ["set-cookie", "better-auth.two_factor=; Max-Age=0; Path=/; HttpOnly"],
        ],
      },
    );
  const enrolmentResponse = () =>
    Response.json({ token: "x" }, { headers: { "set-cookie": sessionCookie } });
  const verify = (path: string, cookie?: string) =>
    new Request(`https://auth.test/api/auth/two-factor/${path}`, {
      method: "POST",
      ...(cookie ? { headers: { cookie } } : {}),
    });

  it.each(["verify-totp", "verify-backup-code"])(
    "is recorded when %s answers a password sign-in",
    async (path) => {
      const { handler, sessionStampStore } = setup(undefined, { response: signedCodeResponse });

      await handler(verify(path, "better-auth.two_factor=2fa-abc.sig"));

      expect(sessionStampStore.stampMfaCompleted).toHaveBeenCalledWith(
        "fresh-token",
        expect.any(Date),
      );
      expect(sessionStampStore.stampPasswordAuth).toHaveBeenCalledWith(
        "fresh-token",
        expect.any(Date),
      );
    },
  );

  it("is not recorded when the code verifies a session that already exists", async () => {
    const { handler, sessionStampStore } = setup(undefined, { response: enrolmentResponse });

    await handler(verify("verify-totp", "better-auth.session_token=old-token.sig"));

    expect(sessionStampStore.stampMfaCompleted).toHaveBeenCalled();
    expect(sessionStampStore.stampPasswordAuth).not.toHaveBeenCalled();
  });

  it("is not recorded when a stale challenge cookie rides along an enrolment", async () => {
    const { handler, sessionStampStore } = setup(undefined, { response: enrolmentResponse });

    await handler(
      verify(
        "verify-totp",
        "better-auth.two_factor=2fa-stale.sig; better-auth.session_token=old.sig",
      ),
    );

    expect(sessionStampStore.stampMfaCompleted).toHaveBeenCalled();
    expect(sessionStampStore.stampPasswordAuth).not.toHaveBeenCalled();
  });

  it("is not recorded when the code is wrong", async () => {
    const { handler, sessionStampStore } = setup(undefined, {
      response: () => Response.json({ code: "INVALID_CODE" }, { status: 401 }),
    });

    await handler(verify("verify-totp", "better-auth.two_factor=2fa-abc.sig"));

    expect(sessionStampStore.stampPasswordAuth).not.toHaveBeenCalled();
  });
});

describe("security notices", () => {
  const post = (path: string) =>
    new Request(`https://auth.test/api/auth${path}`, {
      method: "POST",
      headers: { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/130.0 Safari/537.36" },
    });

  it.each([
    ["enrolling", "/two-factor/verify-totp", false, "two_factor_enabled"],
    ["turning off", "/two-factor/disable", true, "two_factor_disabled"],
    [
      "regenerating backup codes",
      "/two-factor/generate-backup-codes",
      true,
      "backup_codes_regenerated",
    ],
    ["changing the password", "/change-password", false, "password_changed"],
  ] as const)("emails the person after %s", async (_label, path, twoFactorEnabled, kind) => {
    const { handler, notices } = setup(undefined, {
      twoFactorEnabled,
      response: rotatedSessionResponse,
    });

    await handler(post(path));

    expect(notices.notify).toHaveBeenCalledWith({
      kind,
      userId: "subject-1",
      at: expect.any(Date),
      userAgent: "Mozilla/5.0 (Macintosh) Chrome/130.0 Safari/537.36",
    });
  });

  it("says nothing when the change did not happen", async () => {
    const { handler, notices } = setup(undefined, {
      response: () => Response.json({ code: "INVALID_CODE" }, { status: 401 }),
    });

    await handler(post("/two-factor/generate-backup-codes"));

    expect(notices.notify).not.toHaveBeenCalled();
  });

  it("says nothing for step-up verification of an already enabled factor", async () => {
    const { handler, notices } = setup(undefined, { twoFactorEnabled: true });

    await handler(post("/two-factor/verify-totp"));

    expect(notices.notify).not.toHaveBeenCalled();
  });
});

describe("trusted browsers", () => {
  const post = (path: string) =>
    new Request(`https://auth.test/api/auth${path}`, { method: "POST" });

  it.each([
    ["turning two-step off", "/two-factor/disable", true],
    ["turning two-step on", "/two-factor/verify-totp", false],
    ["regenerating backup codes", "/two-factor/generate-backup-codes", true],
    ["changing the password", "/change-password", false],
    ["ending sessions", "/revoke-sessions", false],
  ] as const)("ends trust after %s", async (_label, path, twoFactorEnabled) => {
    const { handler, trustedDevices } = setup(undefined, {
      twoFactorEnabled,
      response: rotatedSessionResponse,
    });

    await handler(post(path));

    expect(trustedDevices.revokeAll).toHaveBeenCalledWith(null, "subject-1");
  });

  it("ends trust and says so when the authenticator is replaced on an account that has two-step", async () => {
    const { handler, trustedDevices, notices } = setup(undefined, { twoFactorEnabled: true });

    await handler(post("/two-factor/enable"));

    expect(trustedDevices.revokeAll).toHaveBeenCalledWith(null, "subject-1");
    expect(notices.notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "backup_codes_regenerated", userId: "subject-1" }),
    );
  });

  it("leaves trust alone on a first enrolment, which its verification step ends", async () => {
    const { handler, trustedDevices } = setup(undefined, { twoFactorEnabled: false });

    await handler(post("/two-factor/enable"));

    expect(trustedDevices.revokeAll).not.toHaveBeenCalled();
  });

  it("keeps trust when the change did not happen", async () => {
    const { handler, trustedDevices } = setup(undefined, {
      twoFactorEnabled: true,
      response: () => Response.json({ code: "INVALID_CODE" }, { status: 401 }),
    });

    await handler(post("/two-factor/generate-backup-codes"));

    expect(trustedDevices.revokeAll).not.toHaveBeenCalled();
  });

  it("keeps trust across a plain sign-out and a step-up verification", async () => {
    const { handler, trustedDevices } = setup(undefined, { twoFactorEnabled: true });

    await handler(post("/sign-out"));
    await handler(post("/two-factor/verify-totp"));

    expect(trustedDevices.revokeAll).not.toHaveBeenCalled();
  });
});

describe("when a lookup fails before 2FA changes", () => {
  it("refuses with a retryable 503 instead of a 500 when the session lookup fails", async () => {
    const { auth, handler } = setup(undefined, {
      getSession: async () => {
        throw new Error("db down");
      },
    });

    const response = await handler(
      new Request("https://auth.test/api/auth/two-factor/verify-totp", { method: "POST" }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("5");
    expect(auth.handler).not.toHaveBeenCalled();
  });

  it("does not turn 2FA off when the policy cannot be read", async () => {
    const { auth, handler } = setup(undefined, {
      twoFactorEnabled: true,
      readTwoFactorRequirement: async () => {
        throw new Error("db down");
      },
    });

    const response = await handler(
      new Request("https://auth.test/api/auth/two-factor/disable", { method: "POST" }),
    );

    expect(response.status).toBe(503);
    expect(auth.handler).not.toHaveBeenCalled();
  });

  it("returns an authorisation error rather than a 500 when the issued code's session cannot be confirmed", async () => {
    const getSession = vi.fn().mockRejectedValue(new Error("db down"));
    const captureAuthorizationSession = vi.fn();
    const handler = createAuthRequestHandler({
      issuedCodeGate: async () => null,
      log: silentLog(),
      durable: { settle: vi.fn(async () => undefined) },
      notices: { notify: vi.fn(async () => undefined) },
      sessionStampStore: {} as never,
      deviceSessions: async ({ response }) => response,
      sessionSnapshots: { snapshotOf: async () => null },
      readTwoFactorRequirement: vi.fn(),
      auth: {
        handler: vi.fn(async () =>
          Response.json({ redirectURI: "https://shop.example/auth/callback?code=issued-code" }),
        ),
        api: { getSession },
      } as never,
      oidcSessions: {
        runTokenRequest: vi.fn(async (_code, action) => action()),
        captureAuthorizationSession,
      } as never,
    });

    const response = await handler(
      new Request("https://auth.test/api/auth/sign-in/email", { method: "POST" }),
    );

    expect(response.status).not.toBe(500);
    expect(captureAuthorizationSession).not.toHaveBeenCalled();
  });
});

describe("a refused link", () => {
  const redirectTo = (location: string) => () =>
    new Response(null, { status: 302, headers: { location } });
  const done = "https://auth.test/account-action/done";
  const run = async (location: string) => {
    const { handler } = setup(undefined, { response: redirectTo(location) });
    return handler(new Request("https://auth.test/api/auth/magic-link/verify?token=secret-token"));
  };

  it("reaches the done page with the code and nothing the library added", async () => {
    const response = await run(
      `${done}?error=EXPIRED_TOKEN&error_description=${encodeURIComponent("token secret-token for a@b.test")}`,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${done}?error=EXPIRED_TOKEN`);
  });

  it("keeps a code the page has no words for out of the address", async () => {
    const response = await run(`${done}?error=${encodeURIComponent("<script>alert(1)</script>")}`);
    expect(response.headers.get("location")).toBe(`${done}?error=unknown`);
  });

  it("leaves a link the issuer started, which names its provider, to the route that owns it", async () => {
    const location = `${done}?provider=google&error=access_denied&error_description=no`;
    expect((await run(location)).headers.get("location")).toBe(location);
  });

  it("leaves every other redirect alone", async () => {
    const location = "https://account.test/account/security?error=EXPIRED_TOKEN";
    expect((await run(location)).headers.get("location")).toBe(location);
  });

  it.each([
    "https://account.test/account/security?state=abc123&error=access_denied&error_description=no",
    "https://account.test/other/path?error=EXPIRED_TOKEN&state=xyz#frag",
    "https://other.test/callback?error=some_unlisted_code&error_description=detail",
  ])("returns a redirect away from the done page byte-for-byte unchanged: %s", async (location) => {
    expect((await run(location)).headers.get("location")).toBe(location);
  });
});
