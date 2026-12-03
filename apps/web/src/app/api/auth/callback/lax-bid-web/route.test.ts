import { RESTORE_MARKER_COOKIE } from "@/lib/legal-entity/restore-loop";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeAuthorizationCode = vi.fn();
const validateCallbackState = vi.fn();
const readBidSessionId = vi.fn();
const setBidSessionCookie = vi.fn();
const clearBidSessionCookie = vi.fn();
const readSession = vi.fn();
const invalidateSession = vi.fn();
const rotateAuthenticated = vi.fn();
const isRevoked = vi.fn(async (_id: string) => false);

vi.mock("@/lib/bff/oidc.server", () => ({
  exchangeAuthorizationCode,
  validateCallbackState,
}));
vi.mock("@/lib/bff/public-origin-url.server", () => ({
  resolvePublicOriginUrl: (path: string) => new URL(path, "https://lax.bid"),
}));
vi.mock("@/lib/bff/redis.server", () => ({
  getBffRedis: () => ({}),
}));
vi.mock("@/lib/bff/session-cookie.server", () => ({
  readBidSessionId,
  setBidSessionCookie,
  clearBidSessionCookie,
}));
vi.mock("@/lib/bff/session-store.server", () => ({
  BidBffSessionStore: class {
    read = readSession;
    invalidate = invalidateSession;
    rotateAuthenticated = rotateAuthenticated;
    isRevoked = isRevoked;
  },
}));
const mayExchange = vi.fn(async (_headers: Pick<Headers, "get">) => true);
const recordFailedExchange = vi.fn(async (_headers: Pick<Headers, "get">, _cause?: unknown) => {});
vi.mock("@/lib/bff/visitor-sign-in-limit.server", () => ({
  bidVisitorSignIn: { mayExchange, recordFailedExchange },
}));
const markBidSilentQuiet = vi.fn();
const markBidSilentGuestResult = vi.fn();
const markBidSilentNotice = vi.fn();
vi.mock("@/lib/auth/silent-sign-in/cookies.server", () => ({
  markBidSilentQuiet,
  markBidSilentGuestResult,
  markBidSilentNotice,
  clearBidSilentSuppressed: vi.fn(),
}));

const applySignInRestore = vi.fn(async () => {});
vi.mock("@/lib/legal-entity/sign-in-restore.server", () => ({ applySignInRestore }));

const { GET } = await import("./route");

function request(query: string) {
  return new NextRequest(`https://lax.bid/api/auth/callback/lax-bid-web?${query}`);
}

describe("Bid BFF OIDC callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mayExchange.mockImplementation(async () => true);
    isRevoked.mockImplementation(async () => false);
    readBidSessionId.mockReturnValue("pending-session");
    readSession.mockResolvedValue({
      kind: "pending",
      state: "expected-state",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      nextPath: "/home",
    });
    // Like the real check: the callback's state must equal the pending sign-in's.
    validateCallbackState.mockImplementation(
      (expected: string, received: string | null) => received !== null && expected === received,
    );
    exchangeAuthorizationCode.mockResolvedValue({
      subject: "user-1",
      sid: "identity-session-1",
    });
    rotateAuthenticated.mockResolvedValue("authenticated-session");
  });

  it("binds state, nonce and PKCE before rotating the browser session", async () => {
    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://lax.bid/auth/post-login?next=%2Fhome&auth_fresh=1",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(validateCallbackState).toHaveBeenCalledWith("expected-state", "expected-state");
    expect(exchangeAuthorizationCode).toHaveBeenCalledWith({
      code: "authorization-code",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      requireRecentAuthentication: false,
      maxAgeSeconds: 300,
    });
    expect(rotateAuthenticated).toHaveBeenCalledWith(
      "pending-session",
      { subject: "user-1", sid: "identity-session-1" },
      undefined,
    );
    expect(setBidSessionCookie).toHaveBeenCalledWith(
      response,
      "authenticated-session",
      "authenticated",
    );
    expect(invalidateSession).not.toHaveBeenCalled();
    expect(markBidSilentNotice).not.toHaveBeenCalled();
  });

  it("restores the person's account on the sign-in redirect, once the session exists", async () => {
    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(applySignInRestore).toHaveBeenCalledTimes(1);
    expect(applySignInRestore).toHaveBeenCalledWith(response, {
      sessionId: "authenticated-session",
      request: expect.any(NextRequest),
    });
  });

  it("starts the new session without a restore marker left from before", async () => {
    const response = await GET(request("state=expected-state&code=authorization-code"));

    const marker = response.headers
      .getSetCookie()
      .find((c) => c.startsWith(`${RESTORE_MARKER_COOKIE}=`));
    expect(marker, "restore marker is cleared").toBeDefined();
    expect(marker).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/);
  });

  it("still signs the person in when the account restore throws", async () => {
    applySignInRestore.mockRejectedValueOnce(new Error("restore exploded"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://lax.bid/auth/post-login?next=%2Fhome&auth_fresh=1",
    );
    expect(setBidSessionCookie).toHaveBeenCalledWith(
      response,
      "authenticated-session",
      "authenticated",
    );
    expect(invalidateSession).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("does not try to restore an account when the callback does not sign anyone in", async () => {
    validateCallbackState.mockReturnValue(false);
    await GET(request("state=other-state&code=authorization-code"));
    exchangeAuthorizationCode.mockRejectedValueOnce(new Error("exchange failed"));
    validateCallbackState.mockReturnValue(true);
    await GET(request("state=expected-state&code=authorization-code"));

    expect(applySignInRestore).not.toHaveBeenCalled();
  });

  it("sets silent notice cookie after successful silent probe exchange", async () => {
    readSession.mockResolvedValue({
      kind: "pending",
      state: "expected-state",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      nextPath: "/catalog",
      entryIntent: "silent",
    });

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(markBidSilentNotice).toHaveBeenCalledWith(response);
  });

  it("invalidates the replaced session after a successful re-login", async () => {
    readSession.mockImplementation(async (id: string) => {
      if (id === "prior-session") {
        return { kind: "authenticated", subject: "user-1" };
      }
      return {
        kind: "pending",
        state: "expected-state",
        codeVerifier: "pkce-verifier",
        nonce: "expected-nonce",
        nextPath: "/home",
        replacesSessionId: "prior-session",
      };
    });

    await GET(request("state=expected-state&code=authorization-code"));

    expect(invalidateSession).toHaveBeenCalledWith("prior-session");
  });

  it("rejects a callback that arrives after logout and does not restore the old session", async () => {
    readSession.mockResolvedValue({
      kind: "pending",
      state: "expected-state",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      nextPath: "/home",
      replacesSessionId: "prior-session",
    });
    isRevoked.mockImplementation(async (id: string) => id === "prior-session");

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
    expect(rotateAuthenticated).not.toHaveBeenCalled();
    expect(setBidSessionCookie).not.toHaveBeenCalled();
    expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    expect(response.headers.get("location")).toContain("/login?error=oidc_callback");
  });

  it("leaves the sign-in under way untouched when the callback state does not match", async () => {
    validateCallbackState.mockReturnValue(false);

    const response = await GET(request("state=attacker-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://lax.bid/login?error=oidc_callback&next=%2Fhome&sign_in=kept",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(invalidateSession).not.toHaveBeenCalled();
    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
    expect(clearBidSessionCookie).not.toHaveBeenCalled();
    expect(setBidSessionCookie).not.toHaveBeenCalled();
  });

  it.each([
    ["no state", "error=access_denied"],
    ["another state", "error=access_denied&state=attacker-state"],
  ])("does not end a sign-in or session on an error callback with %s", async (_name, query) => {
    readSession.mockResolvedValue({
      kind: "pending",
      state: "expected-state",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      nextPath: "/home",
      entryIntent: "reauth",
      replacesSessionId: "prior-session",
    });
    validateCallbackState.mockImplementation(
      (expected: string, received: string | null) => expected === received,
    );

    const response = await GET(request(query));

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("sign_in")).toBe("kept");
    expect(location.searchParams.get("intent")).toBe("reauth");
    expect(invalidateSession).not.toHaveBeenCalled();
    expect(clearBidSessionCookie).not.toHaveBeenCalled();
    expect(setBidSessionCookie).not.toHaveBeenCalled();
    expect(markBidSilentQuiet).not.toHaveBeenCalled();
  });

  it("ends the sign-in on an error callback that carries its state", async () => {
    validateCallbackState.mockImplementation(
      (expected: string, received: string | null) => expected === received,
    );

    const response = await GET(request("error=access_denied&state=expected-state"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/login?error=");
    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
  });

  it("restores the replaced session when an error callback with its state ends a re-sign-in", async () => {
    readSession.mockImplementation(async (id: string) => {
      if (id === "prior-session") return { kind: "authenticated", subject: "user-1" };
      return {
        kind: "pending",
        state: "expected-state",
        codeVerifier: "pkce-verifier",
        nonce: "expected-nonce",
        nextPath: "/home",
        entryIntent: "reauth",
        replacesSessionId: "prior-session",
      };
    });

    const response = await GET(request("error=access_denied&state=expected-state"));

    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    expect(setBidSessionCookie).toHaveBeenCalledWith(response, "prior-session", "authenticated");
    expect(clearBidSessionCookie).not.toHaveBeenCalled();
  });

  it.each([
    ["an error", "error=access_denied"],
    ["a bad state", "state=attacker-state&code=authorization-code"],
  ])("leaves a signed-in browser signed in when the callback carries %s", async (_name, query) => {
    readSession.mockResolvedValue({ kind: "authenticated", subject: "user-1" });
    validateCallbackState.mockReturnValue(false);

    const response = await GET(request(query));

    expect(response.status).toBe(302);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/home");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(invalidateSession).not.toHaveBeenCalled();
    expect(clearBidSessionCookie).not.toHaveBeenCalled();
    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
  });

  it("restores the prior session when reauth subject mismatches", async () => {
    readBidSessionId.mockReturnValue("pending-session");
    readSession.mockImplementation(async (id: string) => {
      if (id === "prior-session") {
        return { kind: "authenticated", subject: "user-original" };
      }
      if (id === "pending-session") {
        return {
          kind: "pending",
          state: "expected-state",
          codeVerifier: "pkce-verifier",
          nonce: "expected-nonce",
          nextPath: "/home",
          entryIntent: "reauth",
          replacesSessionId: "prior-session",
        };
      }
      return null;
    });
    exchangeAuthorizationCode.mockResolvedValue({
      subject: "user-attacker",
      sid: "identity-session-2",
    });

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://lax.bid/login?error=reauth_subject_mismatch&next=%2Fhome&restored=1&intent=reauth",
    );
    expect(setBidSessionCookie).toHaveBeenCalledWith(response, "prior-session", "authenticated");
    expect(rotateAuthenticated).not.toHaveBeenCalled();
  });

  it("redirects silent probe login_required to nextPath as guest with quiet cookie", async () => {
    readSession.mockResolvedValue({
      kind: "pending",
      state: "expected-state",
      codeVerifier: "pkce-verifier",
      nonce: "expected-nonce",
      nextPath: "/catalog",
      entryIntent: "silent",
    });

    const response = await GET(request("error=login_required&state=expected-state"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://lax.bid/catalog");
    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
    expect(markBidSilentQuiet).toHaveBeenCalledWith(response);
    expect(markBidSilentGuestResult).toHaveBeenCalledWith(response);
    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
  });

  describe("silent sign-in, with the issuer's error callbacks as it sends them", () => {
    beforeEach(() => {
      readSession.mockResolvedValue({
        kind: "pending",
        state: "expected-state",
        codeVerifier: "pkce-verifier",
        nonce: "expected-nonce",
        nextPath: "/catalog",
        entryIntent: "silent",
      });
    });

    function expectGuestPage(response: Response) {
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("https://lax.bid/catalog");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
      expect(markBidSilentQuiet).toHaveBeenCalledWith(response);
      expect(markBidSilentGuestResult).toHaveBeenCalledWith(response);
      expect(setBidSessionCookie).not.toHaveBeenCalled();
      expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
    }

    it.each([
      "login_required",
      "consent_required",
      "client_disabled",
      "account_selection_required",
    ])("opens the page as a guest on %s without a state, never the sign-in page", async (error) => {
      const response = await GET(
        request(`error=${error}&error_description=Authentication%20required`),
      );

      expectGuestPage(response);
      expect(response.headers.get("location")).not.toContain("/login");
      // Nothing ties a callback with no state to this sign-in: the session is not touched.
      expect(invalidateSession).not.toHaveBeenCalled();
    });

    it("opens the page as a guest on login_required with its state, ending the sign-in", async () => {
      const response = await GET(request("error=login_required&state=expected-state"));

      expectGuestPage(response);
      expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    });

    it("opens the page as a guest on an error with another state, without touching the session", async () => {
      const response = await GET(request("error=login_required&state=another-state"));

      expectGuestPage(response);
      expect(invalidateSession).not.toHaveBeenCalled();
    });

    it("opens the page as a guest on a code with another state, without exchanging it", async () => {
      const response = await GET(request("code=authorization-code&state=another-state"));

      expectGuestPage(response);
      expect(invalidateSession).not.toHaveBeenCalled();
    });
  });

  describe("a silent check's callback with no sign-in under way", () => {
    beforeEach(() => {
      // An earlier tab's silent check already used the pending sign-in.
      readSession.mockResolvedValue(null);
    });

    function expectGuestLanding(response: Response, location: string) {
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(location);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
      expect(markBidSilentQuiet).toHaveBeenCalledWith(response);
      expect(markBidSilentGuestResult).toHaveBeenCalledWith(response);
      expect(invalidateSession).not.toHaveBeenCalled();
      expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
    }

    it.each([
      "login_required",
      "interaction_required",
      "consent_required",
      "account_selection_required",
    ])("opens home as a guest on %s, never the sign-in page", async (error) => {
      const response = await GET(request(`error=${error}&state=used-state`));

      expectGuestLanding(response, "https://lax.bid/");
    });

    it("opens home as a guest on login_required when the browser has no session cookie", async () => {
      readBidSessionId.mockReturnValue(undefined);

      const response = await GET(request("error=login_required&state=used-state"));

      expectGuestLanding(response, "https://lax.bid/");
      expect(readSession).not.toHaveBeenCalled();
    });

    it("opens the callback's safe next path as a guest", async () => {
      const response = await GET(request("error=login_required&next=%2Fsales"));

      expectGuestLanding(response, "https://lax.bid/sales");
    });

    it("ignores an unsafe next path and opens home", async () => {
      const response = await GET(request("error=login_required&next=%2F%2Fevil.example"));

      expectGuestLanding(response, "https://lax.bid/");
    });

    it("still sends any other error to the sign-in error page", async () => {
      const response = await GET(request("error=access_denied&state=used-state"));

      expect(response.headers.get("location")).toMatch(/^https:\/\/lax\.bid\/login\?error=/);
      expect(markBidSilentGuestResult).not.toHaveBeenCalled();
    });
  });

  it("does not redirect callback failures back into the OIDC callback route", async () => {
    validateCallbackState.mockReturnValue(false);
    const response = await GET(request("state=bad&code=authorization-code"));
    const location = response.headers.get("location") ?? "";
    expect(location).toMatch(/^https:\/\/lax\.bid\/login\?/);
    expect(location).not.toContain("/api/auth/callback");
  });

  it("invalidates the pending session when code exchange or rotation fails", async () => {
    exchangeAuthorizationCode.mockRejectedValue(new Error("invalid verifier"));

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://lax.bid/login?error=oidc_exchange&next=%2Fhome",
    );
    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
    expect(clearBidSessionCookie).toHaveBeenCalledWith(response);
  });

  it("does not call the issuer for a visitor whose code exchanges keep failing", async () => {
    mayExchange.mockImplementation(async () => false);

    const response = await GET(request("state=expected-state&code=authorization-code"));

    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("error=oidc_exchange");
    expect(invalidateSession).toHaveBeenCalledWith("pending-session");
  });

  it("counts a refused code exchange against the visitor", async () => {
    exchangeAuthorizationCode.mockRejectedValue(new Error("invalid_grant"));

    await GET(request("state=expected-state&code=made-up"));

    expect(recordFailedExchange).toHaveBeenCalledTimes(1);
    expect(recordFailedExchange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: "invalid_grant" }),
    );
  });

  it("does not count a successful exchange against the visitor", async () => {
    await GET(request("state=expected-state&code=authorization-code"));

    expect(recordFailedExchange).not.toHaveBeenCalled();
  });
});
