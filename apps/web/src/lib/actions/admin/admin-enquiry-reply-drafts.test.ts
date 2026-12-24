import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), deny: vi.fn() }));

vi.mock("server-only", () => ({}));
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

const { saveReplyDraftAction, readReplyDraftAction } = await import("./admin-enquiry-reply-drafts");

const ENQUIRY = "6d0f1c7e-0d6f-4a53-9c43-3b1f2f0a1c11";
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const view = {
  draft: { body: "Hello", savedAt: "2026-12-12T11:00:00.000Z" },
  others: [{ userId: "u-sam", name: "Sam", savedAt: "2026-12-12T10:58:00.000Z" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.deny.mockResolvedValue(null);
});

describe("saveReplyDraftAction", () => {
  it("puts only the text, as typed, to the enquiry's draft", async () => {
    mocks.fetch.mockResolvedValue(json({ data: view }, 200));
    expect(await saveReplyDraftAction(ENQUIRY, "Hello ")).toEqual({ ok: true, data: view });
    const [path, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/admin/enquiries/${ENQUIRY}/reply-draft`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ body: "Hello " });
  });

  it("refuses a malformed id or too long a text before the API is called", async () => {
    expect(await saveReplyDraftAction("nope", "x")).toMatchObject({ ok: false, status: 400 });
    expect(await saveReplyDraftAction(ENQUIRY, "a".repeat(5001))).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("is refused without the reply capability, before the API is called", async () => {
    mocks.deny.mockResolvedValue({ ok: false, error: "Forbidden", status: 403 });
    expect(await saveReplyDraftAction(ENQUIRY, "x")).toMatchObject({ ok: false, status: 403 });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("carries the status and code of a refusal, and never the text back", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "enquiry_closed" }, 409));
    const result = await saveReplyDraftAction(ENQUIRY, "Private words");
    expect(result).toEqual({
      ok: false,
      error: "The draft was not saved.",
      status: 409,
      errorCode: "enquiry_closed",
    });
    expect(JSON.stringify(result)).not.toContain("Private words");
  });

  it("answers 503 when the API does not answer", async () => {
    mocks.fetch.mockRejectedValue(new Error("down"));
    expect(await saveReplyDraftAction(ENQUIRY, "x")).toMatchObject({ ok: false, status: 503 });
  });
});

describe("readReplyDraftAction", () => {
  it("reads the draft and who else is writing", async () => {
    mocks.fetch.mockResolvedValue(json({ data: view }, 200));
    expect(await readReplyDraftAction(ENQUIRY)).toEqual({ ok: true, data: view });
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(`/admin/enquiries/${ENQUIRY}/reply-draft`);
  });

  it("carries a refusal's status", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "reply_forbidden" }, 403));
    expect(await readReplyDraftAction(ENQUIRY)).toMatchObject({
      ok: false,
      status: 403,
      errorCode: "reply_forbidden",
    });
  });
});
