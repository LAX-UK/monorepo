import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { createRequireAuth } from "./require-auth.js";

function appWithScopes(scopes: readonly string[]) {
  const authenticator: IAuthenticator = {
    getSessionUser: async () => ({ id: "user-1", role: "client", staffRoles: [], scopes }),
  };
  const app = new Hono();
  app.use("/protected", createRequireAuth(authenticator));
  app.get("/protected", (c) => c.json({ ok: true }));
  app.post("/protected", (c) => c.json({ ok: true }));
  app.get("/public", (c) => c.json({ ok: true }));
  return app;
}

function appWithLegacyScopes(scopes: readonly string[] | undefined) {
  const authenticator = {
    getSessionUser: async () => ({
      id: "legacy-user",
      role: "client" as const,
      ...(scopes === undefined ? {} : { scopes }),
    }),
  } as unknown as IAuthenticator;
  const app = new Hono();
  app.use("/protected", createRequireAuth(authenticator));
  app.get("/protected", (c) => c.json({ ok: true }));
  return app;
}

describe("require-auth resource scope enforcement", () => {
  it("requires bid.read on protected reads before route authorization", async () => {
    expect((await appWithScopes(["bid.read"]).request("/protected")).status).toBe(200);
    const denied = await appWithScopes(["bid.write"]).request("/protected");
    expect(denied.status).toBe(403);
    await expect(denied.json()).resolves.toMatchObject({
      code: "insufficient_scope",
      requiredScope: "bid.read",
    });
  });

  it("requires bid.write on protected mutations and leaves public routes public", async () => {
    expect(
      (await appWithScopes(["bid.write"]).request("/protected", { method: "POST" })).status,
    ).toBe(200);
    expect(
      (await appWithScopes(["bid.read"]).request("/protected", { method: "POST" })).status,
    ).toBe(403);
    expect((await appWithScopes([]).request("/public")).status).toBe(200);
  });

  it.each([
    ["missing", undefined],
    ["empty", []],
  ] as const)("fails closed for %s legacy scope claims", async (_label, scopes) => {
    const response = await appWithLegacyScopes(scopes).request("/protected");
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "insufficient_scope",
      requiredScope: "bid.read",
    });
  });
});

describe("require-auth 401 codes", () => {
  function appRejecting(
    reason: "token_key_unknown" | "token_expired" | null | "throws" | "absent",
  ) {
    const authenticator: IAuthenticator = {
      getSessionUser: async () => null,
      ...(reason === "absent"
        ? {}
        : {
            diagnoseRejection: async () => {
              if (reason === "throws") throw new Error("jwks down");
              return reason;
            },
          }),
    };
    const app = new Hono();
    let handlerRan = false;
    app.use("/protected", createRequireAuth(authenticator));
    app.post("/protected", (c) => {
      handlerRan = true;
      return c.json({ ok: true });
    });
    return { app, ran: () => handlerRan };
  }

  it.each(["token_key_unknown", "token_expired"] as const)(
    "returns %s, before any handler runs, when a fresh token would fix the request",
    async (reason) => {
      const { app, ran } = appRejecting(reason);
      const res = await app.request("/protected", { method: "POST" });
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toEqual({ error: "Unauthorized", code: reason });
      expect(ran()).toBe(false);
    },
  );

  it.each([null, "throws", "absent"] as const)(
    "keeps session_required for every other 401 (%s)",
    async (reason) => {
      const res = await appRejecting(reason).app.request("/protected", { method: "POST" });
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toEqual({
        error: "Unauthorized",
        code: "session_required",
      });
    },
  );
});

describe("require-auth rejection log", () => {
  afterEach(() => vi.restoreAllMocks());

  async function rejected(authenticator: IAuthenticator) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const app = new Hono();
    app.use("/protected", createRequireAuth(authenticator));
    app.get("/protected", (c) => c.json({ ok: true }));
    const res = await app.request("/protected", {
      headers: { authorization: "Bearer secret.jwt.value", cookie: "a=b" },
    });
    expect(res.status).toBe(401);
    return warn.mock.calls.filter(([name]) => name === "auth_rejected");
  }

  it("logs session_required for a credential that did not verify", async () => {
    const calls = await rejected({ getSessionUser: async () => null });
    expect(calls).toEqual([["auth_rejected", { reason: "session_required", method: "GET" }]]);
  });

  it("logs the replaceable token code", async () => {
    const calls = await rejected({
      getSessionUser: async () => null,
      diagnoseRejection: async () => "token_expired",
    });
    expect(calls[0]?.[1]).toMatchObject({ reason: "token_expired" });
  });

  it.each(["no_bid_profile", "identity_disabled", "merged"] as const)(
    "logs %s with the sid flag only, and nothing that identifies the token or person",
    async (branch) => {
      const calls = await rejected({
        getSessionUser: async () => null,
        refusalBranch: () => ({ branch, hasSessionId: true }),
      });
      expect(calls).toEqual([
        ["auth_rejected", { reason: branch, hasSessionId: true, method: "GET" }],
      ]);
      expect(JSON.stringify(calls)).not.toMatch(/secret|user-1|@/);
    },
  );
});

describe("require-auth rejection logging", () => {
  function appRejecting(extra: Partial<IAuthenticator> = {}) {
    const authenticator: IAuthenticator = { getSessionUser: async () => null, ...extra };
    const app = new Hono();
    app.use("/protected", createRequireAuth(authenticator));
    app.get("/protected", (c) => c.json({ ok: true }));
    return app;
  }

  afterEach(() => vi.restoreAllMocks());

  it("logs nothing for an anonymous 401", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const res = await appRejecting().request("/protected");
    expect(res.status).toBe(401);
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs one line with the closed-set reason for a credentialed refusal", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const app = appRejecting({
      refusalBranch: () => ({ branch: "no_bid_profile", hasSessionId: true }),
    });
    const res = await app.request("/protected", { headers: { authorization: "Bearer secret" } });
    expect(res.status).toBe(401);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("auth_rejected", {
      reason: "no_bid_profile",
      hasSessionId: true,
      method: "GET",
    });
  });

  it("logs a credentialed 401 with no specific refusal as session_required", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await appRejecting().request("/protected", { headers: { authorization: "Bearer x" } });
    expect(warn).toHaveBeenCalledWith("auth_rejected", {
      reason: "session_required",
      method: "GET",
    });
  });
});
