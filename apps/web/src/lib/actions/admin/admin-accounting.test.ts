import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), deny: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: mocks.deny,
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => mocks.fetch(...args),
}));

const { releaseAccountingDocumentAction, tryAgainAccountingDocumentAction } = await import(
  "./admin-accounting"
);

const DOCUMENT = "6d0f1c7e-0d6f-4a53-9c43-3b1f2f0a1c11";
const staleSignIn = () =>
  new Response(JSON.stringify({ error: "Recent sign-in required", code: "step_up_required" }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.deny.mockResolvedValue(null);
});

describe.each([
  ["try again", tryAgainAccountingDocumentAction],
  ["release", releaseAccountingDocumentAction],
])("accounting %s on a stale sign-in", (_name, action) => {
  it("answers step_up_required so the list asks the person to confirm it's them", async () => {
    mocks.fetch.mockResolvedValue(staleSignIn());
    expect(await action({ documentId: DOCUMENT })).toEqual({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });
  });

  it("keeps the reason for any other refusal", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(JSON.stringify({ error: "This document cannot be sent now." }), { status: 409 }),
    );
    expect(await action({ documentId: DOCUMENT })).toMatchObject({ ok: false, status: 409 });
  });
});
