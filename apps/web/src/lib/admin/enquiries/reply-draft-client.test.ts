import { afterEach, describe, expect, it, vi } from "vitest";
import { readReplyDraft, saveReplyDraft } from "./reply-draft-client";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => vi.clearAllMocks());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const view = { draft: { body: "Hi", savedAt: "2026-12-12T11:00:00.000Z" }, others: [] };

describe("reply draft client", () => {
  it("puts the text to the enquiry's draft route and reads the view back", async () => {
    fetchMock.mockResolvedValue(json({ data: view }));
    expect(await saveReplyDraft("e-1", "Hi")).toEqual({ ok: true, data: view });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/admin/enquiries/e-1/reply-draft");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ body: "Hi" });
  });

  it("reads with a GET", async () => {
    fetchMock.mockResolvedValue(json({ data: view }));
    expect(await readReplyDraft("e-1")).toEqual({ ok: true, data: view });
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBeUndefined();
  });

  it("carries a refusal's status and code", async () => {
    fetchMock.mockResolvedValue(json({ error: "enquiry_closed" }, 409));
    expect(await saveReplyDraft("e-1", "x")).toMatchObject({
      ok: false,
      status: 409,
      errorCode: "enquiry_closed",
    });
  });

  it("treats an answer it cannot read as a failed save, and lets a dead network throw", async () => {
    fetchMock.mockResolvedValue(json({ data: { nope: true } }));
    expect(await saveReplyDraft("e-1", "x")).toMatchObject({ ok: false, status: 502 });
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(saveReplyDraft("e-1", "x")).rejects.toThrow();
  });
});
