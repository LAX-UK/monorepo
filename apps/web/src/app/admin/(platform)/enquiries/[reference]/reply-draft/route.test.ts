import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => mocks.fetch(...args),
}));

const { GET, PUT } = await import("./route");

const ID = "6d0f1c7e-0d6f-4a53-9c43-3b1f2f0a1c11";
const params = (reference = ID) => ({ params: Promise.resolve({ reference }) });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const view = { draft: null, others: [] };
const put = (
  body: unknown,
  headers: Record<string, string> = { "sec-fetch-site": "same-origin" },
) =>
  new Request(`http://localhost:3000/admin/enquiries/${ID}/reply-draft`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

beforeEach(() => vi.clearAllMocks());

describe("PUT reply-draft", () => {
  it("passes the text to the API's draft route and returns its data uncached", async () => {
    mocks.fetch.mockResolvedValue(json({ data: view }));
    const res = await PUT(put({ body: "Hello " }), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: view });
    const [path, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/admin/enquiries/${ID}/reply-draft`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ body: "Hello " });
  });

  it("refuses a write from another site before the API is called", async () => {
    const res = await PUT(put({ body: "x" }, { "sec-fetch-site": "cross-site" }), params());
    expect(res.status).toBe(403);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("refuses a malformed id, an over-long text and other fields", async () => {
    expect((await PUT(put({ body: "x" }), params("nope"))).status).toBe(400);
    expect((await PUT(put({ body: "a".repeat(5001) }), params())).status).toBe(400);
    expect((await PUT(put({ body: "x", to: "a@b.c" }), params())).status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("passes on a refusal's status and code, and never the text", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "enquiry_closed" }, 409));
    const res = await PUT(put({ body: "Private words" }), params());
    expect(res.status).toBe(409);
    const text = JSON.stringify(await res.json());
    expect(text).toBe('{"error":"enquiry_closed"}');
  });

  it("answers 503 when the API does not answer", async () => {
    mocks.fetch.mockRejectedValue(new Error("down"));
    expect((await PUT(put({ body: "x" }), params())).status).toBe(503);
  });
});

describe("GET reply-draft", () => {
  it("reads the draft and who else is writing", async () => {
    mocks.fetch.mockResolvedValue(json({ data: view }));
    const res = await GET(new Request("http://localhost:3000/x"), params());
    expect(await res.json()).toEqual({ data: view });
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(`/admin/enquiries/${ID}/reply-draft`);
  });

  it("passes on a 403 and refuses a malformed id", async () => {
    mocks.fetch.mockResolvedValue(json({ error: "reply_forbidden" }, 403));
    expect((await GET(new Request("http://localhost:3000/x"), params())).status).toBe(403);
    expect((await GET(new Request("http://localhost:3000/x"), params("nope"))).status).toBe(400);
  });
});
