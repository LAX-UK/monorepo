import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  consentUrl: vi.fn(),
  status: vi.fn(),
  capability: vi.fn(),
  fetch: vi.fn(),
  redirect: vi.fn(),
  allowed: vi.fn(),
}));

const ENTITIES = [
  { legalEntity: "london_auction_xchange", legalName: "London Auction Xchange LTD" },
  { legalEntity: "london_art_exchange", legalName: "London Art Exchange Ltd" },
];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  assertAdminCapabilityForRedirect: (requirement: unknown) => {
    mocks.capability(requirement);
    return mocks.allowed();
  },
}));
vi.mock("@/lib/data/http/admin-books-connection.server", () => ({
  getBooksConsentUrl: mocks.consentUrl,
  getBooksManagementStatus: mocks.status,
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => mocks.fetch(...args),
}));

const { BOOKS_CONNECTION_MANAGE_ACCESS } = await import("@/lib/navigation/staff-nav-access");
const { connectBooksAction, disconnectBooksAction } = await import("./admin-books-connection");

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const goodConnect = { organizationId: "20121345788", entity: "london_auction_xchange" };
const staleSignIn = () =>
  new Response(JSON.stringify({ error: "Recent sign-in required", code: "step_up_required" }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.allowed.mockResolvedValue({ ok: true });
  mocks.status.mockResolvedValue({ configured: true, entities: ENTITIES, connections: [] });
});

const connected = (organizationId: string, orphan = false) => ({
  organizationId,
  organizationName: "Existing",
  legalEntity: "london_auction_xchange",
  connectedBy: null,
  connectedAt: null,
  lastRefreshedAt: null,
  status: "healthy",
  lastRefreshErrorCode: null,
  orphan,
});

describe("connectBooksAction", () => {
  it("sends the person to Zoho when the sign-in is recent", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "url", url: "https://accounts.zoho.test/auth" });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow(
      "redirect:https://accounts.zoho.test/auth",
    );
    expect(mocks.consentUrl).toHaveBeenCalledWith(goodConnect);
  });

  it("asks the person to confirm it is them when the sign-in is stale", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "step_up_required" });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow();
    expect(decodeURIComponent(String(mocks.redirect.mock.calls[0]?.[0]))).toContain(
      "intent=reauth",
    );
  });

  it("refuses a malformed id or entity without calling the API", async () => {
    for (const bad of [
      { ...goodConnect, organizationId: "0123456" },
      { ...goodConnect, organizationId: "abc" },
      { ...goodConnect, entity: "someone_else" },
    ]) {
      await expect(connectBooksAction(form(bad))).rejects.toThrow("books=error_rejected");
    }
    expect(mocks.consentUrl).not.toHaveBeenCalled();
  });

  it("says the organisation is reserved when the API refuses it as protected, and a generic refusal otherwise", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "rejected", protectedOrganisation: true });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow(
      "books=error_protected_organization",
    );
    mocks.consentUrl.mockResolvedValue({ kind: "rejected", protectedOrganisation: false });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow("books=error_rejected");
  });

  it("does nothing for a person who may not manage Books connections", async () => {
    mocks.allowed.mockResolvedValue({ ok: false, message: "no" });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow("error_not_authorised");
    expect(mocks.consentUrl).not.toHaveBeenCalled();
    expect(mocks.capability).toHaveBeenCalledWith(BOOKS_CONNECTION_MANAGE_ACCESS);
  });

  it("asks to disconnect first when the company already has a different organisation", async () => {
    mocks.status.mockResolvedValue({
      configured: true,
      entities: ENTITIES,
      connections: [connected("20999999999")],
    });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow(
      "books=error_disconnect_first",
    );
    expect(mocks.consentUrl).not.toHaveBeenCalled();
  });

  it("lets the same organisation reconnect, and ignores an orphan row of the company", async () => {
    mocks.consentUrl.mockResolvedValue({ kind: "url", url: "https://accounts.zoho.test/auth" });
    mocks.status.mockResolvedValue({
      configured: true,
      entities: ENTITIES,
      connections: [connected("20121345788"), connected("20999999999", true)],
    });
    await expect(connectBooksAction(form(goodConnect))).rejects.toThrow("redirect:https://");
  });
});

describe("disconnectBooksAction", () => {
  it("posts the organisation id and returns to Finance › Integrations › Zoho Books", async () => {
    mocks.fetch.mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(disconnectBooksAction(form({ organizationId: "20121345788" }))).rejects.toThrow(
      "books=disconnected",
    );
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/admin/integrations/zoho-books?books=disconnected",
    );
    const [path, init] = mocks.fetch.mock.calls[0] as [string, { body: string }];
    expect(path).toBe("/admin/finance/integrations/books/disconnect");
    expect(JSON.parse(init.body)).toEqual({ organizationId: "20121345788" });
  });

  it("does nothing for a person who may not manage Books connections", async () => {
    mocks.allowed.mockResolvedValue({ ok: false, message: "no" });
    await expect(disconnectBooksAction(form({ organizationId: "20121345788" }))).rejects.toThrow(
      "error_not_authorised",
    );
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.capability).toHaveBeenCalledWith(BOOKS_CONNECTION_MANAGE_ACCESS);
  });

  it("goes to sign in again on a stale sign-in", async () => {
    mocks.fetch.mockResolvedValue(staleSignIn());
    await expect(disconnectBooksAction(form({ organizationId: "20121345788" }))).rejects.toThrow();
    expect(decodeURIComponent(String(mocks.redirect.mock.calls[0]?.[0]))).toContain(
      "intent=reauth",
    );
  });

  it("reports a failed disconnect with a fixed code", async () => {
    mocks.fetch.mockResolvedValue(new Response("{}", { status: 503 }));
    await expect(disconnectBooksAction(form({ organizationId: "20121345788" }))).rejects.toThrow(
      "error_unavailable",
    );
  });
});
