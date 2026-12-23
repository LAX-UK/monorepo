import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/http/hc-server", () => ({ getServerApiBase: () => "http://api.test" }));
vi.mock("@/lib/data/http/public-api-headers.server", () => ({
  publicApiHeaders: async () => ({ origin: "https://lax.bid", "x-visitor": "203.0.113.9" }),
}));

import { getUnsubscribePreview, unsubscribeOneClick } from "./email-unsubscribe.server";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = (status: number) => new Response(null, { status });

describe("unsubscribeOneClick", () => {
  it("passes the visitor's address and origin on, so the API limits the visitor", async () => {
    fetchMock.mockResolvedValue(answer(200));
    await unsubscribeOneClick("abc.def");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api.test/email/unsubscribe?t=abc.def&via=one_click");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ origin: "https://lax.bid", "x-visitor": "203.0.113.9" });
  });

  it.each([
    [200, "done"],
    [409, "essential"],
    [400, "invalid"],
    [429, "unavailable"],
    [500, "unavailable"],
    [503, "unavailable"],
  ] as const)("maps an API %s to %s", async (status, outcome) => {
    fetchMock.mockResolvedValue(answer(status));
    expect(await unsubscribeOneClick("abc.def")).toBe(outcome);
  });

  it("calls a network failure unavailable, not an invalid link, and logs a warning", async () => {
    fetchMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    expect(await unsubscribeOneClick("abc.def")).toBe("unavailable");
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("getUnsubscribePreview", () => {
  it("passes the visitor's address and origin on, so page views are not counted together", async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { scope: "global", email: "a@b.c" } }));
    await getUnsubscribePreview("abc.def");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({ origin: "https://lax.bid", "x-visitor": "203.0.113.9" });
  });

  it("loads the public preview from the absolute internal API", async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { scope: "global", email: "a@b.c" } }));
    await getUnsubscribePreview("token/with spaces");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://api.test/email/unsubscribe/preview?t=token%2Fwith%20spaces",
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ cache: "no-store" });
  });
});
