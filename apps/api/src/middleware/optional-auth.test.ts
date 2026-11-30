import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type {
  AuthRejectionReason,
  AuthenticatedUser,
  IAuthenticator,
} from "../services/interfaces/authenticator.js";
import { createOptionalAuth } from "./optional-auth.js";

const USER: AuthenticatedUser = {
  id: "user-1",
  role: "client",
  staffRoles: [],
  scopes: ["bid.read"],
};

function appFor(options: {
  user?: AuthenticatedUser | null;
  rejection?: AuthRejectionReason | null | "throws";
}) {
  const diagnoseRejection = vi.fn(async () => {
    if (options.rejection === "throws") throw new Error("jwks down");
    return options.rejection ?? null;
  });
  const authenticator: IAuthenticator = {
    getSessionUser: async () => options.user ?? null,
    diagnoseRejection,
  };
  const app = new Hono<{ Variables: { userId?: string } }>();
  app.use("/lots/:id", createOptionalAuth(authenticator));
  app.get("/lots/:id", (c) => c.json({ userId: c.get("userId") ?? null }));
  app.use("/enquiries", createOptionalAuth(authenticator));
  app.post("/enquiries", (c) => c.json({ userId: c.get("userId") ?? null }));
  return { app, diagnoseRejection };
}

const withBearer = { headers: { authorization: "Bearer api.jwt" } };

describe("createOptionalAuth", () => {
  it("serves a visitor with no credential anonymously, without asking why", async () => {
    const { app, diagnoseRejection } = appFor({ rejection: "token_key_unknown" });
    const res = await app.request("/lots/1");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ userId: null });
    expect(diagnoseRejection).not.toHaveBeenCalled();
  });

  it("sets the signed-in user for a valid credential", async () => {
    const { app } = appFor({ user: USER });
    const res = await app.request("/lots/1", withBearer);
    await expect(res.json()).resolves.toEqual({ userId: "user-1" });
  });

  it.each([[[]], [["lax.portfolio.read"]], [["bid.write"]], [["lax.staff.tools.read"]]])(
    "serves a token without bid.read anonymously (%j)",
    async (scopes) => {
      const { app, diagnoseRejection } = appFor({ user: { ...USER, scopes } });
      const res = await app.request("/lots/1", withBearer);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ userId: null });
      expect(diagnoseRejection).not.toHaveBeenCalled();
    },
  );

  it.each([[["bid.read"]], [[]], [["lax.portfolio.read"]]])(
    "serves a write without bid.write anonymously (%j)",
    async (scopes) => {
      const { app } = appFor({ user: { ...USER, scopes } });
      const res = await app.request("/enquiries", { method: "POST", ...withBearer });
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ userId: null });
    },
  );

  it("acts as the person on a write with bid.write", async () => {
    const { app } = appFor({ user: { ...USER, scopes: ["bid.read", "bid.write"] } });
    const res = await app.request("/enquiries", { method: "POST", ...withBearer });
    await expect(res.json()).resolves.toEqual({ userId: "user-1" });
  });

  it.each(["token_key_unknown", "token_expired"] as const)(
    "answers 401 %s when the credential is one a fresh token replaces",
    async (code) => {
      const { app } = appFor({ rejection: code });
      const res = await app.request("/lots/1", withBearer);
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toEqual({ error: "Unauthorized", code });
    },
  );

  it.each([null, "throws"] as const)(
    "keeps any other rejected credential anonymous (%s)",
    async (rejection) => {
      const { app } = appFor({ rejection });
      const res = await app.request("/lots/1", withBearer);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ userId: null });
    },
  );
});
