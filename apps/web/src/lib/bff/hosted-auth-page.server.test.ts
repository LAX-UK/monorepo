import { beforeEach, describe, expect, it, vi } from "vitest";

const ended = vi.fn();
const redirect = vi.fn();

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("@/lib/auth/guards.server", () => ({ redirectIfAuthenticated: async () => undefined }));
vi.mock("./ended-session.server", () => ({ bidSessionHasEnded: () => ended() }));
vi.mock("./config.server", () => ({ bffConfig: () => ({ issuer: "https://auth.test" }) }));

const { ensureHostedAuthRedirect } = await import("./hosted-auth-page.server");

async function loginStart(query: string): Promise<URL> {
  await ensureHostedAuthRedirect({ route: "login", searchParams: new URLSearchParams(query) });
  return new URL(redirect.mock.calls[0]?.[0] as string, "https://bid.test");
}

describe("ensureHostedAuthRedirect sign-in reason", () => {
  beforeEach(() => {
    ended.mockReset();
    redirect.mockReset();
  });

  it("gives the reason for an ended session and keeps the return path", async () => {
    ended.mockResolvedValue(true);
    const url = await loginStart("next=%2Faccount%2Fbids&auth=required");
    expect(url.pathname).toBe("/api/auth/login");
    expect(url.searchParams.get("next")).toBe("/account/bids");
    expect(url.searchParams.get("sign_in_reason")).toBe("session_expired");
  });

  it("takes no reason from the address", async () => {
    ended.mockResolvedValue(false);
    const url = await loginStart("session_expired=1&sign_in_reason=session_expired");
    expect(url.searchParams.has("sign_in_reason")).toBe(false);
  });
});
