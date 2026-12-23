import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHOP_ADMIN_LOGIN_COOKIE } from "../../../../lib/session-cookie.js";
import { startStaffLogin } from "../../../../server/application/start-staff-login.js";

const cookieStore = new Map<string, { value: string }>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => cookieStore.get(name),
    set: (name: string, value: string) => {
      cookieStore.set(name, { value });
    },
    delete: (name: string) => {
      cookieStore.delete(name);
    },
  }),
}));

vi.mock("../../../../server/container", () => ({
  getShopAdminContainer: () => ({
    config: {
      NODE_ENV: "test",
      publicOrigin: "https://admin.example.com",
      oidcIssuer: "https://id.example.com",
      oidcClientId: "lax-shop-admin",
    },
    startStaffLogin,
  }),
}));

function pendingLogin() {
  const raw = cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)?.value;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
}

describe("GET /api/auth/login", () => {
  beforeEach(() => {
    cookieStore.clear();
  });

  it("asks Identity for a fresh sign-in on a step-up's sign in again (reauth=1)", async () => {
    const { GET } = await import("./route.js");
    const response = await GET(
      new Request(
        `https://admin.example.com/api/auth/login?reauth=1&returnTo=${encodeURIComponent("/orders/x?tab=refunds")}`,
      ),
    );

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(`${location.origin}${location.pathname}`).toBe(
      "https://id.example.com/api/auth/oauth2/authorize",
    );
    expect(location.searchParams.get("prompt")).toBe("login");
    expect(location.searchParams.get("max_age")).toBe("0");
    const pending = pendingLogin();
    expect(pending?.returnTo).toBe("/orders/x?tab=refunds");
    expect(typeof pending?.reauthRequestedAt).toBe("number");
  });

  it("starts an ordinary sign-in without prompt or max_age", async () => {
    const { GET } = await import("./route.js");
    const response = await GET(
      new Request("https://admin.example.com/api/auth/login?returnTo=/orders/x"),
    );

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.has("prompt")).toBe(false);
    expect(location.searchParams.has("max_age")).toBe(false);
    expect(pendingLogin()?.returnTo).toBe("/orders/x");
    expect(pendingLogin()).not.toHaveProperty("reauthRequestedAt");
  });

  it("treats any reauth value but 1 as an ordinary sign-in", async () => {
    const { GET } = await import("./route.js");
    const response = await GET(
      new Request("https://admin.example.com/api/auth/login?reauth=yes&returnTo=/orders/x"),
    );
    expect(new URL(response.headers.get("location") ?? "").searchParams.has("prompt")).toBe(false);
  });

  it("keeps an off-site returnTo out, even on a reauth", async () => {
    const { GET } = await import("./route.js");
    await GET(
      new Request("https://admin.example.com/api/auth/login?reauth=1&returnTo=//evil.example/x"),
    );
    expect(pendingLogin()?.returnTo).toBe("/overview");
  });
});
