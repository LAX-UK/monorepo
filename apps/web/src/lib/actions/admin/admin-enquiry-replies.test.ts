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

const { sendEnquiryReplyAction, retryEnquiryReplyAction } = await import("./admin-enquiry-replies");

const ENQUIRY = "6d0f1c7e-0d6f-4a53-9c43-3b1f2f0a1c11";
const MESSAGE = "0b9a5f2e-7c1d-4e0a-8f3b-5a6d7e8f9a0b";
const input = { messageId: MESSAGE, lastSeenMessageId: null, body: "Thursday is fine." };
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.deny.mockResolvedValue(null);
});

describe("sendEnquiryReplyAction", () => {
  it("posts only the three fields the API reads, to the enquiry's replies", async () => {
    mocks.fetch.mockResolvedValue(
      json(
        {
          data: { messageId: MESSAGE, outboxId: "o", status: "waiting_on_client", replayed: false },
        },
        201,
      ),
    );
    const result = await sendEnquiryReplyAction(ENQUIRY, { ...input, to: "someone@example.com" });
    // An unknown field is refused here, before it reaches the API.
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(mocks.fetch).not.toHaveBeenCalled();

    expect(await sendEnquiryReplyAction(ENQUIRY, input)).toEqual({
      ok: true,
      data: { messageId: MESSAGE, outboxId: "o", status: "waiting_on_client", replayed: false },
    });
    const [path, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/admin/enquiries/${ENQUIRY}/replies`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(input);
  });

  it("carries the status and code of a refusal, and the newest message of a changed thread", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "thread_changed", newestMessageId: "msg-9" }, 409));
    expect(await sendEnquiryReplyAction(ENQUIRY, input)).toEqual({
      ok: false,
      error: "The reply was not sent.",
      status: 409,
      errorCode: "thread_changed",
      meta: { newestMessageId: "msg-9" },
    });
    mocks.fetch.mockResolvedValue(json({ error: "rate_limited" }, 429));
    expect(await sendEnquiryReplyAction(ENQUIRY, input)).toMatchObject({
      status: 429,
      errorCode: "rate_limited",
    });
  });

  it("answers 503 with no code when the API does not answer", async () => {
    mocks.fetch.mockRejectedValue(new Error("offline"));
    expect(await sendEnquiryReplyAction(ENQUIRY, input)).toEqual({
      ok: false,
      error: "The Bid API didn't answer.",
      status: 503,
    });
  });

  it("is refused without the capability, and never reaches the API", async () => {
    mocks.deny.mockResolvedValue({ ok: false, error: "no", status: 403 });
    expect(await sendEnquiryReplyAction(ENQUIRY, input)).toMatchObject({ status: 403 });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("refuses an empty reply or a bad id without calling the API", async () => {
    expect(await sendEnquiryReplyAction(ENQUIRY, { ...input, body: "  " })).toMatchObject({
      status: 400,
    });
    expect(await sendEnquiryReplyAction("not-an-id", input)).toMatchObject({ status: 400 });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe("retryEnquiryReplyAction", () => {
  it("posts with no body to the reply's retry path", async () => {
    mocks.fetch.mockResolvedValue(
      json(
        { data: { messageId: MESSAGE, outboxId: "o", status: "in_progress", replayed: false } },
        200,
      ),
    );
    await retryEnquiryReplyAction(ENQUIRY, MESSAGE);
    const [path, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/admin/enquiries/${ENQUIRY}/replies/${MESSAGE}/retry`);
    expect(init).toEqual({ method: "POST" });
  });

  it("carries a refusal's status and code", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "reply_not_retryable" }, 409));
    expect(await retryEnquiryReplyAction(ENQUIRY, MESSAGE)).toMatchObject({
      status: 409,
      errorCode: "reply_not_retryable",
    });
  });
});
