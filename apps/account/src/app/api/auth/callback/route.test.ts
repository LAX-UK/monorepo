import { sealPendingLogin } from "@/lib/pending-login-cookie";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "k".repeat(32);
const NAME = "__Host-lax-account-login";
const cookieValues = new Map<string, string>();
const cookieSet = vi.fn();
const cookieDelete = vi.fn();
const completeAccountLogin = vi.fn();
const mayExchange = vi.fn(async (_headers: Pick<Headers, "get">) => true);
const recordFailedExchange = vi.fn(async (_headers: Pick<Headers, "get">, _cause?: unknown) => {});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined),
    set: cookieSet,
    delete: cookieDelete,
  }),
}));
vi.mock("@/server/container", () => ({
  getLaxAccountContainer: () => ({
    config: {
      publicOrigin: "https://account.test",
      sessionEncryptionKey: KEY,
      sessionTtlSeconds: 600,
    },
    cookies: { sessionCookie: "__Host-lax-account-session", loginCookie: NAME, secure: true },
    sessions: {},
    completeAccountLogin,
    visitorSignIn: { mayExchange, recordFailedExchange },
  }),
}));

const { GET } = await import("./route");

const pending = JSON.stringify({
  state: "st",
  nonce: "n",
  codeVerifier: "v",
  returnTo: "/account",
});
const callback = () => GET(new Request("https://account.test/api/auth/callback?code=c&state=st"));
const restarted = (response: Response) =>
  (response.headers.get("location") ?? "").includes("/api/auth/login");

describe("GET /api/auth/callback pending-login cookie", () => {
  beforeEach(() => {
    cookieValues.clear();
    cookieSet.mockReset();
    cookieDelete.mockReset();
    completeAccountLogin.mockReset();
    mayExchange.mockReset();
    mayExchange.mockResolvedValue(true);
    recordFailedExchange.mockReset();
    completeAccountLogin.mockResolvedValue({ sessionId: "sess", returnTo: "/account" });
  });

  it("completes the sign-in from a correctly signed cookie", async () => {
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    const response = await callback();
    expect(completeAccountLogin).toHaveBeenCalledOnce();
    expect(response.headers.get("location")).toBe("https://account.test/account");
  });

  it("restarts sign-in, without exchanging the code, for a tampered cookie", async () => {
    const [, sig] = sealPendingLogin(pending, KEY).split(".") as [string, string];
    const forged = Buffer.from(pending.replace('"st"', '"zz"')).toString("base64url");
    cookieValues.set(NAME, `${forged}.${sig}`);
    const response = await callback();
    expect(restarted(response)).toBe(true);
    expect(completeAccountLogin).not.toHaveBeenCalled();
  });

  it("restarts sign-in for an unsigned plain-JSON value", async () => {
    cookieValues.set(NAME, pending);
    expect(restarted(await callback())).toBe(true);
    expect(completeAccountLogin).not.toHaveBeenCalled();
  });

  const clearedWithSameAttributes = () =>
    expect(cookieSet).toHaveBeenCalledWith(NAME, "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });

  it("clears the pending cookie with the attributes it was set with after a sign-in", async () => {
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    await callback();
    clearedWithSameAttributes();
    expect(cookieDelete).not.toHaveBeenCalledWith(NAME);
  });

  it("clears the pending cookie with the attributes it was set with after a failed exchange", async () => {
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    completeAccountLogin.mockRejectedValueOnce(new Error("exchange_failed"));
    const response = await callback();
    expect(response.headers.get("location")).toContain("error=auth_failed");
    clearedWithSameAttributes();
  });

  it("leaves the browser signed out when a sign-out ended this sign-in", async () => {
    const { PendingLoginEndedError } = await import("@/server/application/complete-account-login");
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    completeAccountLogin.mockRejectedValueOnce(new PendingLoginEndedError(true));
    const response = await callback();
    expect(response.headers.get("location")).toBe("https://account.test/");
    expect(cookieSet).not.toHaveBeenCalledWith(
      "__Host-lax-account-session",
      expect.any(String),
      expect.anything(),
    );
    clearedWithSameAttributes();
  });

  it("shows the sign-in error when the callback was only already taken, not signed out", async () => {
    const { PendingLoginEndedError } = await import("@/server/application/complete-account-login");
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    completeAccountLogin.mockRejectedValueOnce(new PendingLoginEndedError(false));
    const response = await callback();
    expect(response.headers.get("location")).toBe("https://account.test/?error=auth_failed");
    clearedWithSameAttributes();
  });

  it("lands quietly, without an error, when a retried callback finds this browser signed in", async () => {
    const { PendingLoginEndedError } = await import("@/server/application/complete-account-login");
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    cookieValues.set("__Host-lax-account-session", "existing-session");
    completeAccountLogin.mockRejectedValueOnce(new PendingLoginEndedError(false));
    const response = await callback();
    expect(response.headers.get("location")).toBe("https://account.test/");
    expect(cookieSet).not.toHaveBeenCalledWith(
      "__Host-lax-account-session",
      expect.anything(),
      expect.anything(),
    );
    clearedWithSameAttributes();
  });

  it("ignores a value under the old unprefixed name", async () => {
    cookieValues.set("lax-account-login-pending", pending);
    expect(restarted(await callback())).toBe(true);
    expect(completeAccountLogin).not.toHaveBeenCalled();
  });

  it("does not call the issuer for a visitor whose code exchanges keep failing", async () => {
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    mayExchange.mockResolvedValue(false);
    const response = await callback();
    expect(completeAccountLogin).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://account.test/?error=auth_failed");
  });

  it("counts a refused code exchange against the visitor, but not a sign-in that was ended", async () => {
    cookieValues.set(NAME, sealPendingLogin(pending, KEY));
    completeAccountLogin.mockRejectedValueOnce(new Error("invalid_grant"));
    await callback();
    expect(recordFailedExchange).toHaveBeenCalledTimes(1);

    const { PendingLoginEndedError } = await import("@/server/application/complete-account-login");
    completeAccountLogin.mockRejectedValueOnce(new PendingLoginEndedError(true));
    await callback();
    expect(recordFailedExchange).toHaveBeenCalledTimes(1);
  });
});
