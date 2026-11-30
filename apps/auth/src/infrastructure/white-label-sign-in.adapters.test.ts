import { auctionsBidderProfilePath } from "@auction/identity-contracts";
import { describe, expect, it, vi } from "vitest";
import { HttpAuctionsBidderReader } from "./http-auctions-bidder-reader.js";
import {
  BetterAuthWhiteLabelSessions,
  BrowserWhiteLabelSignOut,
  IdentityWhiteLabelAssurance,
  IdentityWhiteLabelSubjects,
} from "./white-label-sign-in.adapters.js";

describe("IdentityWhiteLabelAssurance", () => {
  function assurance(opts: {
    staff?: boolean;
    required?: boolean;
    evidence?: { subjectId: string; mfaCompletedAt: Date | null } | null;
  }) {
    return new IdentityWhiteLabelAssurance({
      isStaff: async () => opts.staff ?? false,
      readRequirement: async () => ({ required: opts.required ?? false, sources: [] }),
      sessions: {
        findIdentitySession: async () =>
          opts.evidence === null
            ? null
            : ({ subjectId: "u1", mfaCompletedAt: null, ...opts.evidence } as never),
      },
    });
  }
  const session = { subjectId: "u1", sessionId: "s1" };

  it("reports the requirement and this sign-in's own two-step evidence", async () => {
    expect(
      await assurance({
        required: true,
        evidence: { subjectId: "u1", mfaCompletedAt: new Date() },
      }).read(session),
    ).toEqual({ isStaff: false, twoStepRequired: true, twoStepCompleted: true });
  });

  it("does not count evidence from another person's or a missing session", async () => {
    expect(
      (
        await assurance({
          required: true,
          evidence: { subjectId: "other", mfaCompletedAt: new Date() },
        }).read(session)
      ).twoStepCompleted,
    ).toBe(false);
    expect((await assurance({ evidence: null }).read(session)).twoStepCompleted).toBe(false);
  });

  it("reports staff", async () => {
    expect((await assurance({ staff: true }).read(session)).isStaff).toBe(true);
  });
});

describe("BetterAuthWhiteLabelSessions", () => {
  it("reads the session row (no cookie cache, no renewal)", async () => {
    const getSession = vi.fn(async () => ({ user: { id: "u1" }, session: { id: "s1" } }));
    const sessions = new BetterAuthWhiteLabelSessions({ api: { getSession } } as never);
    expect(await sessions.current(new Headers())).toEqual({ subjectId: "u1", sessionId: "s1" });
    expect(getSession).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      query: { disableRefresh: true, disableCookieCache: true },
    });
  });

  it("is null without a session", async () => {
    const sessions = new BetterAuthWhiteLabelSessions({
      api: { getSession: async () => null },
    } as never);
    expect(await sessions.current(new Headers())).toBeNull();
  });
});

describe("IdentityWhiteLabelSubjects", () => {
  const record = {
    id: "u1",
    email: "jane@example.com",
    name: "Jane",
    emailVerified: true,
    identityDisabledAt: null,
    mergedIntoSubjectId: null,
  };
  function reader(over: Record<string, unknown> = {}, deletionRequestedAt: Date | null = null) {
    return new IdentityWhiteLabelSubjects({
      findById: async () => ({ ...record, ...over }),
      readSecurityStatus: async () => ({ deletionRequestedAt }) as never,
    });
  }

  it("marks a normal account usable", async () => {
    expect(await reader().find("u1")).toEqual({
      email: "jane@example.com",
      emailVerified: true,
      status: "usable",
    });
  });

  it.each([
    ["disabled", { identityDisabledAt: new Date() }, null, "unusable"],
    ["merged", { mergedIntoSubjectId: "u2" }, null, "unusable"],
    ["being deleted", {}, new Date(), "deleting"],
    ["disabled and being deleted", { identityDisabledAt: new Date() }, new Date(), "unusable"],
  ] as const)("marks a %s account %s", async (_name, over, deletion, status) => {
    expect((await reader(over, deletion).find("u1"))?.status).toBe(status);
  });
});

describe("BrowserWhiteLabelSignOut", () => {
  it("runs the issuer's own sign-out as a same-origin POST and returns its cookies", async () => {
    const authHandler = vi.fn(
      async (_request: Request) =>
        new Response("{}", { status: 200, headers: { "set-cookie": "a=; Max-Age=0" } }),
    );
    const signOut = {
      end: vi.fn(async (_s: unknown, endRecord: () => Promise<Response>) => endRecord()),
    };
    const adapter = new BrowserWhiteLabelSignOut({
      signOut,
      authHandler,
      signOutUrl: "https://auth.lax.bid/api/auth/sign-out",
    });
    const result = await adapter.end(new Headers({ cookie: "session=x" }), {
      subjectId: "u1",
      sessionId: "s1",
    });
    expect(result).toEqual({ ok: true, setCookies: ["a=; Max-Age=0"] });
    const request = authHandler.mock.calls[0]?.[0] as Request;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://auth.lax.bid/api/auth/sign-out");
    expect(request.headers.get("cookie")).toBe("session=x");
    expect(request.headers.get("sec-fetch-site")).toBe("same-origin");
  });
});

describe("HttpAuctionsBidderReader", () => {
  const options = {
    baseUrl: "http://api.internal/",
    clientId: "auth-service",
    clientSecret: "s".repeat(32),
    timeoutMs: 500,
  };

  it("asks Bid with the machine credentials and parses the contract", async () => {
    const fetch = vi.fn(async () => Response.json({ status: "details_required" }));
    const reader = new HttpAuctionsBidderReader({ ...options, fetch: fetch as never });
    expect(await reader.read("u/1")).toEqual({ status: "details_required" });
    expect(fetch).toHaveBeenCalledWith(
      `http://api.internal${auctionsBidderProfilePath("u/1")}`,
      expect.objectContaining({
        headers: {
          "x-identity-client-id": "auth-service",
          "x-identity-client-secret": "s".repeat(32),
        },
      }),
    );
  });

  it.each([
    ["a refusal", async () => new Response("no", { status: 401 })],
    ["a malformed answer", async () => Response.json({ status: "ready", givenName: "J" })],
    ["a network error", async () => Promise.reject(new Error("down"))],
    ["a server error", async () => new Response("down", { status: 503 })],
  ])("rejects on %s", async (_name, impl) => {
    const reader = new HttpAuctionsBidderReader({ ...options, fetch: vi.fn(impl) as never });
    await expect(reader.read("u1")).rejects.toThrow(/auctions_bidder_/);
  });

  it("rejects with a timeout when Bid is slow", async () => {
    const slow = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const reader = new HttpAuctionsBidderReader({
      ...options,
      timeoutMs: 10,
      fetch: slow as never,
    });
    await expect(reader.read("u1")).rejects.toMatchObject({ code: "timeout" });
  });

  it("rejects when not configured", async () => {
    const reader = new HttpAuctionsBidderReader({ ...options, clientSecret: undefined });
    await expect(reader.read("u1")).rejects.toThrow("auctions_bidder_not_configured");
  });
});
