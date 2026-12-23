import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  consentUrl: vi.fn(),
  fetch: vi.fn(),
  flash: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
  assertAdminCapabilityForRedirect: async () => ({ ok: true }),
}));
vi.mock("@/lib/admin/flash/flash.server", () => ({ redirectWithAdminFlash: mocks.flash }));
vi.mock("@/lib/data/http/admin-payments.server", () => ({
  getAdminXeroOAuthConsentUrl: mocks.consentUrl,
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => mocks.fetch(...args),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/data/write-container.server", () => ({ getWriteContainer: () => ({}) }));

const { adminXeroDisconnectAction, adminXeroOAuthStartAction } = await import("./admin-payments");

const XERO = "/admin/integrations/xero";
const staleSignIn = () =>
  new Response(JSON.stringify({ error: "Recent sign-in required", code: "step_up_required" }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });

/** The full-page sign-in again, which comes back to the Xero page. */
function expectSentToSignInAgain() {
  expect(mocks.redirect).toHaveBeenCalledTimes(1);
  const href = decodeURIComponent(String(mocks.redirect.mock.calls[0]?.[0]));
  expect(href).toContain("intent=reauth");
  expect(href).toContain(XERO);
}

beforeEach(() => vi.clearAllMocks());

describe("connecting Xero", () => {
  it("sends the person to Xero when the sign-in is recent", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "url", url: "https://login.xero.test/consent" });
    await expect(adminXeroOAuthStartAction()).rejects.toThrow(
      "redirect:https://login.xero.test/consent",
    );
    expect(mocks.flash).not.toHaveBeenCalled();
  });

  it("asks the person to confirm it's them before sending them to Xero", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "step_up_required" });
    await expect(adminXeroOAuthStartAction()).rejects.toThrow("redirect:");
    expectSentToSignInAgain();
    expect(String(mocks.redirect.mock.calls[0]?.[0])).not.toContain("xero.test");
  });

  it("says so when Xero cannot be started", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "unavailable" });
    await adminXeroOAuthStartAction();
    expect(mocks.flash).toHaveBeenCalledWith(XERO, "error", "Could not start Xero OAuth");
  });
});

describe("disconnecting Xero", () => {
  it("asks the person to confirm it's them when the sign-in is stale", async () => {
    mocks.fetch.mockResolvedValue(staleSignIn());
    await expect(adminXeroDisconnectAction()).rejects.toThrow("redirect:");
    expectSentToSignInAgain();
    expect(mocks.flash).not.toHaveBeenCalled();
  });

  it("does not take a plain 403 for a stale sign-in", async () => {
    mocks.fetch.mockResolvedValue(new Response("{}", { status: 403 }));
    await adminXeroDisconnectAction();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.flash).toHaveBeenCalledWith(XERO, "error", "Disconnect failed");
  });

  it("reports any other failure as before", async () => {
    mocks.fetch.mockResolvedValue(new Response("{}", { status: 503 }));
    await adminXeroDisconnectAction();
    expect(mocks.flash).toHaveBeenCalledWith(XERO, "error", "Disconnect failed");
  });
});
