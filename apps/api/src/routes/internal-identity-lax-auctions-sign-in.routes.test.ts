import {
  LAX_AUCTIONS_SIGN_IN_BODY_MAX_BYTES,
  LAX_AUCTIONS_SIGN_IN_PATH,
} from "@auction/identity-contracts";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createInternalIdentityLaxAuctionsSignInRoutes } from "./internal-identity-lax-auctions-sign-in.routes.js";

vi.mock("@auction/observability", () => ({ Sentry: { captureException: vi.fn() } }));

const credentials = {
  IDENTITY_MACHINE_CLIENT_ID: "auth-service",
  IDENTITY_MACHINE_CLIENT_SECRET: "identity-machine-secret-at-least-32-characters",
};
const SUBJECT = "11111111-1111-4111-8111-111111111111";
const authHeaders = {
  "x-identity-client-id": credentials.IDENTITY_MACHINE_CLIENT_ID,
  "x-identity-client-secret": credentials.IDENTITY_MACHINE_CLIENT_SECRET,
  "content-type": "application/json",
};

function createApp(recordSignIn = vi.fn().mockResolvedValue(undefined)) {
  const app = new Hono().route(
    "/internal/identity",
    createInternalIdentityLaxAuctionsSignInRoutes(
      { laxAuctionsSignIn: { recordSignIn } },
      credentials,
    ),
  );
  return { app, recordSignIn };
}

const post = (app: Hono, body: unknown, headers: Record<string, string> = authHeaders) =>
  app.request(LAX_AUCTIONS_SIGN_IN_PATH, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("internal Identity LAX Auctions sign-in route (Bid)", () => {
  it("records at the contract's path and answers 204 with no body, never cached", async () => {
    const { app, recordSignIn } = createApp();
    const res = await post(app, { subjectId: SUBJECT });
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(recordSignIn).toHaveBeenCalledExactlyOnceWith(SUBJECT);
  });

  it("answers the same 204 whatever the service decides, so existence is not leaked", async () => {
    const { app, recordSignIn } = createApp();
    const res = await post(app, { subjectId: "unknown-subject" });
    expect(res.status).toBe(204);
    expect(recordSignIn).toHaveBeenCalledWith("unknown-subject");
  });

  it("refuses callers without the machine credentials", async () => {
    const { app, recordSignIn } = createApp();
    const wrong = await post(
      app,
      { subjectId: SUBJECT },
      { ...authHeaders, "x-identity-client-secret": "wrong" },
    );
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("cache-control")).toBe("no-store");
    const none = await post(app, { subjectId: SUBJECT }, { "content-type": "application/json" });
    expect(none.status).toBe(401);
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ["not json", "nope"],
    ["empty object", {}],
    ["missing subject", { other: 1 }],
    ["empty subject", { subjectId: "" }],
    ["malformed subject", { subjectId: "has space" }],
    ["subject too long", { subjectId: "a".repeat(200) }],
    ["subject not a string", { subjectId: 42 }],
    ["an extra field", { subjectId: SUBJECT, at: "2027-01-11" }],
  ])("refuses %s without recording", async (_name, body) => {
    const { app, recordSignIn } = createApp();
    const res = await post(app, body);
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("refuses an oversized body before reading it", async () => {
    const { app, recordSignIn } = createApp();
    const res = await post(app, {
      subjectId: SUBJECT,
      padding: "x".repeat(LAX_AUCTIONS_SIGN_IN_BODY_MAX_BYTES),
    });
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("answers 503 when the sign-in can't be recorded", async () => {
    const { app } = createApp(vi.fn().mockRejectedValue(new Error("db down")));
    const res = await post(app, { subjectId: SUBJECT });
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("serves POST only", async () => {
    const { app } = createApp();
    const res = await app.request(LAX_AUCTIONS_SIGN_IN_PATH, { headers: authHeaders });
    expect(res.status).toBe(404);
  });
});
