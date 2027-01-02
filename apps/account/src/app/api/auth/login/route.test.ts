import { openPendingLogin } from "@/lib/pending-login-cookie";
import { startAccountLogin } from "@/server/application/start-account-login";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "k".repeat(32);
const sessionGet = vi.fn();
const cookieValues = new Map<string, string>();
const cookieSet = vi.fn();
const admitStart = vi.fn(
  async (_headers: Pick<Headers, "get">): Promise<unknown> => ({ allowed: true }),
);

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined),
    set: cookieSet,
  }),
}));
vi.mock("@/server/container", () => ({
  getLaxAccountContainer: () => ({
    config: {
      publicOrigin: "https://account.test",
      oidcIssuer: "https://auth.test",
      oidcClientId: "lax-account-web",
      sessionEncryptionKey: KEY,
    },
    cookies: {
      sessionCookie: "lax_account_session",
      loginCookie: "__Host-lax-account-login",
      secure: true,
    },
    sessions: { get: sessionGet },
    startAccountLogin,
    visitorSignIn: { admitStart },
  }),
}));

const { GET } = await import("./route");

const reauth = (extra = "") =>
  GET(
    new Request(
      `https://account.test/api/auth/login?intent=reauth&returnTo=/account/security${extra}`,
    ),
  );

function pendingSaved(): Record<string, unknown> {
  const call = cookieSet.mock.calls.find(([name]) => name === "__Host-lax-account-login");
  return JSON.parse(openPendingLogin(call?.[1] as string, KEY) as string);
}

describe("GET /api/auth/login", () => {
  beforeEach(() => {
    sessionGet.mockReset();
    cookieSet.mockReset();
    cookieValues.clear();
    admitStart.mockReset();
    admitStart.mockResolvedValue({ allowed: true });
  });

  it("stores the pending sign-in signed, under a __Host- name, Secure, Path=/ and no Domain", async () => {
    await GET(new Request("https://account.test/api/auth/login?returnTo=/account"));
    const call = cookieSet.mock.calls.find(([name]) => name === "__Host-lax-account-login");
    expect(call?.[1]).not.toContain("{");
    expect(call?.[2]).toMatchObject({ secure: true, path: "/", httpOnly: true });
    expect(call?.[2]).not.toHaveProperty("domain");
    expect(cookieSet.mock.calls.some(([name]) => name === "lax-account-login-pending")).toBe(false);
  });

  it("asks for a fresh sign-in on behalf of the person signed in here, and remembers who", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    const response = await reauth();
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("prompt")).toBe(
      "login",
    );
    expect(pendingSaved()).toMatchObject({ reauth: true, reauthSubject: "user-a" });
  });

  it("tells the sign-in page why, from the fixed list of reasons", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    const response = await reauth("&reason=add_sign_in_method");
    const url = new URL(response.headers.get("location") ?? "");
    expect(url.searchParams.get("reauth_reason")).toBe("add_sign_in_method");
    expect(url.searchParams.get("prompt")).toBe("login");
  });

  it("drops a reason that is not on the list instead of passing it on", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    for (const reason of ["<script>alert(1)</script>", "delete_everything", ""]) {
      const response = await reauth(`&reason=${encodeURIComponent(reason)}`);
      expect(
        new URL(response.headers.get("location") ?? "").searchParams.has("reauth_reason"),
      ).toBe(false);
    }
  });

  it("does not pass a reason on to an ordinary sign-in", async () => {
    const response = await GET(
      new Request(
        "https://account.test/api/auth/login?returnTo=/account&reason=add_sign_in_method",
      ),
    );
    expect(new URL(response.headers.get("location") ?? "").searchParams.has("reauth_reason")).toBe(
      false,
    );
  });

  it("starts an ordinary sign-in, not a step-up, when there is no session here", async () => {
    const response = await reauth();
    expect(new URL(response.headers.get("location") ?? "").searchParams.has("prompt")).toBe(false);
    expect(pendingSaved().reauth).toBeUndefined();
    expect(sessionGet).not.toHaveBeenCalled();
  });

  it("starts an ordinary sign-in when the session store cannot be read", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockRejectedValue(new Error("redis down"));
    const response = await reauth();
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(pendingSaved().reauth).toBeUndefined();
    expect(pendingSaved().reauthSubject).toBeUndefined();
  });

  it("never turns an ordinary sign-in into a step-up, even with a live session", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    const response = await GET(
      new Request("https://account.test/api/auth/login?returnTo=/account"),
    );
    expect(new URL(response.headers.get("location") ?? "").searchParams.has("prompt")).toBe(false);
    expect(pendingSaved().reauth).toBeUndefined();
  });

  it("ends a step-up in the Confirm it's you window on the fixed completion page", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    await reauth("&display=popup&reason=sign_out_devices");
    expect(pendingSaved()).toMatchObject({
      returnTo: "/api/auth/step-up-complete",
      reauthSubject: "user-a",
    });
  });

  it("never lets the window mark choose another destination", async () => {
    await GET(
      new Request(
        "https://account.test/api/auth/login?display=popup&returnTo=%2F%2Fevil.example%2Fx",
      ),
    );
    expect(pendingSaved()).toMatchObject({ returnTo: "/account" });
  });

  it("never starts a sign-in in the window when nobody is signed in here: it says signed out", async () => {
    for (const setup of [
      () => undefined,
      () => {
        cookieValues.set("lax_account_session", "sess-gone");
        sessionGet.mockResolvedValue(null);
      },
      () => {
        cookieValues.set("lax_account_session", "sess-1");
        sessionGet.mockRejectedValue(new Error("redis down"));
      },
    ]) {
      cookieSet.mockReset();
      setup();
      const response = await reauth("&display=popup&reason=sign_out_other_devices");
      expect(response.headers.get("location")).toBe(
        "https://account.test/api/auth/step-up-complete?status=signed_out",
      );
      expect(cookieSet).not.toHaveBeenCalled();
    }
  });

  it("sends a visitor over budget to the landing notice, before any cookie is set", async () => {
    admitStart.mockResolvedValue({ allowed: false, retryAfterSec: 90 });
    const response = await GET(
      new Request("https://account.test/api/auth/login?returnTo=/account"),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://account.test/?error=rate_limited");
    expect(response.headers.get("retry-after")).toBe("90");
    expect(cookieSet).not.toHaveBeenCalled();
  });

  const signInReason = async (response: Promise<Response>) =>
    new URL((await response).headers.get("location") ?? "").searchParams.get("sign_in_reason");
  const plainLogin = () =>
    GET(new Request("https://account.test/api/auth/login?returnTo=/account/security"));

  it("says the session timed out when the cookie's session is gone, keeping the return path", async () => {
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue(null);
    expect(await signInReason(plainLogin())).toBe("session_expired");
    expect(pendingSaved()).toMatchObject({ returnTo: "/account/security" });
  });

  it("gives no reason on a first visit, for a live session or when it cannot be read", async () => {
    expect(await signInReason(plainLogin())).toBeNull();
    cookieValues.set("lax_account_session", "sess-1");
    sessionGet.mockResolvedValue({ subject: "user-a" });
    expect(await signInReason(plainLogin())).toBeNull();
    sessionGet.mockRejectedValue(new Error("store unavailable"));
    expect(await signInReason(plainLogin())).toBeNull();
  });

  it("takes no reason from the address", async () => {
    expect(
      await signInReason(
        GET(new Request("https://account.test/api/auth/login?sign_in_reason=session_expired")),
      ),
    ).toBeNull();
  });
});
