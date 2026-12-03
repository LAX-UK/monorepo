import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class BidBffSessionRequiredError extends Error {}
  return {
    BidBffSessionRequiredError,
    bffConfig: vi.fn(() => ({
      publicOrigin: "https://lax.bid",
      apiBaseUrl: "https://api.lax.bid",
    })),
    fetchBidApi: vi.fn(),
    readBidSessionId: vi.fn(),
    resourceToken: vi.fn(),
  };
});

vi.mock("@/lib/bff/config.server", () => ({
  BID_API_AUDIENCE: "lax-bid-api",
  bffConfig: mocks.bffConfig,
}));
vi.mock("@/lib/bff/session-cookie.server", () => ({
  readBidSessionId: mocks.readBidSessionId,
}));
vi.mock("@/lib/bff/token-service.server", () => ({
  BidBffSessionRequiredError: mocks.BidBffSessionRequiredError,
  BidBffTokenService: class {
    resourceToken = mocks.resourceToken;
  },
}));
vi.mock("@/lib/http/visitor-ip.server", () => ({
  // Like the real one: nothing to send when the visitor's address cannot be told.
  visitorIpHeadersFor: (ip: string): Record<string, string> =>
    ip === "unknown" ? {} : { "x-lax-client-ip": ip, "x-lax-client-ip-token": "t" },
}));
vi.mock("@/lib/http/visitor-ip", () => ({
  resolveVisitorIp: (headers: Headers) => headers.get("x-test-visitor") ?? "unknown",
}));
vi.mock("@/lib/data/http/bid-api.server", () => ({
  fetchBidApi: mocks.fetchBidApi,
}));

const { GET, PATCH, POST } = await import("./route");

function request() {
  return new NextRequest("https://lax.bid/api/bff/users/me?include=bids");
}

const keyUnknown = () =>
  Response.json({ error: "Unauthorized", code: "token_key_unknown" }, { status: 401 });

const context = { params: Promise.resolve({ path: ["users", "me"] }) };

describe("Bid BFF proxy route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readBidSessionId.mockReturnValue("bff-session-1");
    mocks.resourceToken.mockResolvedValue({
      token: "resource-token",
      session: { kind: "authenticated" },
    });
    mocks.fetchBidApi.mockResolvedValue(Response.json({ ok: true }));
  });

  it("maps an unauthenticated token session to 401", async () => {
    mocks.resourceToken.mockRejectedValueOnce(new mocks.BidBffSessionRequiredError());

    const response = await GET(request(), context);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "session_required" });
    expect(mocks.fetchBidApi).not.toHaveBeenCalled();
  });

  it.each([
    ["saleroom status", ["sales", "sale-1", "saleroom", "status"]],
    ["sale lots", ["sales", "sale-1", "lots"]],
    ["one lot", ["lots", "lot-1"]],
    ["lot bids", ["lots", "lot-1", "bids"]],
    ["lot bid history", ["lots", "lot-1", "bid-history"]],
    ["lot watch count", ["lots", "lot-1", "watch-count"]],
    ["lot documents", ["lots", "lot-1", "documents"]],
  ])("serves %s to a signed-out visitor without a session", async (_name, path) => {
    mocks.resourceToken.mockRejectedValueOnce(new mocks.BidBffSessionRequiredError());

    const response = await GET(new NextRequest(`https://lax.bid/api/bff/${path.join("/")}`), {
      params: Promise.resolve({ path }),
    });

    expect(response.status).toBe(200);
    expect(mocks.fetchBidApi).toHaveBeenCalledTimes(1);
    const init = mocks.fetchBidApi.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(init.headers).has("authorization")).toBe(false);
  });

  it.each([
    ["sale bidders", ["sales", "sale-1", "bidders"]],
    ["a lot's registration", ["lots", "lot-1", "registration"]],
    ["the lot list", ["lots"]],
  ])("still requires a session for %s", async (_name, path) => {
    mocks.resourceToken.mockRejectedValueOnce(new mocks.BidBffSessionRequiredError());

    const response = await GET(new NextRequest(`https://lax.bid/api/bff/${path.join("/")}`), {
      params: Promise.resolve({ path }),
    });

    expect(response.status).toBe(401);
    expect(mocks.fetchBidApi).not.toHaveBeenCalled();
  });

  it.each(["identity endpoint", "Redis", "refresh lock"])(
    "maps %s failures to 503",
    async (dependency) => {
      mocks.resourceToken.mockRejectedValueOnce(new Error(`${dependency} unavailable`));

      const response = await GET(request(), context);

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ error: "identity_unavailable" });
      expect(mocks.fetchBidApi).not.toHaveBeenCalled();
    },
  );

  it("maps Bid API network failures to 502", async () => {
    mocks.fetchBidApi.mockRejectedValueOnce(new TypeError("fetch failed"));

    const response = await GET(request(), context);

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "api_unavailable" });
  });

  it("preserves the upstream status, allowed headers, and streamed body", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("streamed"));
        controller.close();
      },
    });
    mocks.fetchBidApi.mockResolvedValueOnce(
      new Response(body, {
        status: 418,
        statusText: "Upstream status",
        headers: {
          "content-type": "text/plain",
          "x-request-id": "request-1",
          "set-cookie": "secret=value",
        },
      }),
    );

    const response = await GET(request(), context);

    expect(response.status).toBe(418);
    expect(response.statusText).toBe("Upstream status");
    expect(response.headers.get("x-request-id")).toBe("request-1");
    expect(response.headers.has("set-cookie")).toBe(false);
    await expect(response.text()).resolves.toBe("streamed");
  });

  describe("security headers", () => {
    const previewContext = {
      params: Promise.resolve({
        path: ["admin", "compliance", "source-of-funds", "case-1", "documents", "doc-1", "preview"],
      }),
    };
    const previewRequest = () =>
      new NextRequest(
        "https://lax.bid/api/bff/admin/compliance/source-of-funds/case-1/documents/doc-1/preview",
      );

    /** Headers every proxied response carries, PDFs included. */
    function expectSharedApiHeaders(headers: Headers) {
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
      expect(headers.has("content-security-policy-report-only")).toBe(false);
    }

    /** The full policy for anything that is not a PDF: loads nothing, runs nothing. */
    function expectApiPolicy(headers: Headers) {
      expectSharedApiHeaders(headers);
      expect(headers.get("content-security-policy")).toContain("default-src 'none'");
    }

    it("lets the staff app frame a proxied PDF preview from its own origin", async () => {
      mocks.fetchBidApi.mockResolvedValueOnce(
        new Response("%PDF-1.7", {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": 'inline; filename="evidence.pdf"',
            // Upstream framing headers never pass through; the proxy sets its own.
            "content-security-policy": "frame-ancestors https://api.lax.bid",
            "x-frame-options": "DENY",
          },
        }),
      );

      const response = await GET(previewRequest(), previewContext);

      expect(response.status).toBe(200);
      expectSharedApiHeaders(response.headers);
      expect(response.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
      expect(response.headers.get("content-security-policy")).not.toContain(
        "frame-ancestors 'none'",
      );
      expect(response.headers.get("content-security-policy")).not.toContain("nonce-");
      expect(response.headers.get("content-type")).toBe("application/pdf");
    });

    it("sandboxes proxied data responses and never sends the page policy", async () => {
      mocks.fetchBidApi.mockResolvedValueOnce(
        new Response("{}", {
          headers: {
            "content-type": "application/json",
            "content-security-policy": "default-src *",
            "x-content-type-options": "sniff",
          },
        }),
      );

      const response = await GET(request(), context);

      expectApiPolicy(response.headers);
      expect(response.headers.get("content-security-policy")).toBe(
        "default-src 'none'; frame-ancestors 'self'; sandbox",
      );
      expect(response.headers.get("content-security-policy")).not.toContain("script-src");
    });

    it("sends the API policy on its own 401 reply", async () => {
      mocks.resourceToken.mockRejectedValueOnce(new mocks.BidBffSessionRequiredError());

      const response = await GET(request(), context);

      expect(response.status).toBe(401);
      expectApiPolicy(response.headers);
      expect(response.headers.get("content-security-policy")).toContain("sandbox");
    });

    it("sends the API policy on its own 502 reply", async () => {
      mocks.fetchBidApi.mockRejectedValueOnce(new TypeError("fetch failed"));

      const response = await GET(request(), context);

      expect(response.status).toBe(502);
      expectApiPolicy(response.headers);
    });

    it("answers a misconfigured server with its own 500 and the API policy", async () => {
      mocks.bffConfig.mockImplementationOnce(() => {
        throw new Error("OIDC_ISSUER_URL is required for the Bid BFF");
      });
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await GET(request(), context);

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({ error: "proxy_unavailable" });
      expectApiPolicy(response.headers);
      expect(mocks.fetchBidApi).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it("answers a request body that cannot be read with its own 502 and the API policy", async () => {
      const post = new NextRequest("https://lax.bid/api/bff/users/me", {
        method: "PATCH",
        headers: { origin: "https://lax.bid", "content-type": "application/json" },
        body: "{}",
      });
      vi.spyOn(post, "arrayBuffer").mockRejectedValueOnce(new TypeError("body unusable"));

      const response = await PATCH(post, context);

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({ error: "api_unavailable" });
      expectApiPolicy(response.headers);
      expect(mocks.fetchBidApi).not.toHaveBeenCalled();
    });

    it("sends the API policy when a path is not proxied", async () => {
      const response = await GET(request(), {
        params: Promise.resolve({ path: ["not-a-proxied-path"] }),
      });

      expect(response.status).toBe(404);
      expectApiPolicy(response.headers);
    });
  });

  it("replaces the token once and retries when the Bid API reports an unknown signing key", async () => {
    mocks.resourceToken
      .mockResolvedValueOnce({ token: "cached-token", session: { kind: "authenticated" } })
      .mockResolvedValueOnce({ token: "fresh-token", session: { kind: "authenticated" } });
    mocks.fetchBidApi
      .mockResolvedValueOnce(keyUnknown())
      .mockResolvedValueOnce(Response.json({ ok: true }));

    const response = await GET(request(), context);

    expect(response.status).toBe(200);
    expect(mocks.resourceToken).toHaveBeenNthCalledWith(
      2,
      "bff-session-1",
      "lax-bid-api",
      "bid.read",
      { replacing: "cached-token" },
    );
    expect(mocks.fetchBidApi).toHaveBeenCalledTimes(2);
    expect((mocks.fetchBidApi.mock.calls[1]?.[1] as RequestInit).headers).toEqual(
      expect.objectContaining({}),
    );
    expect(
      ((mocks.fetchBidApi.mock.calls[1]?.[1] as RequestInit).headers as Headers).get(
        "authorization",
      ),
    ).toBe("Bearer fresh-token");
  });

  it.each([
    ["a bare 401", () => new Response(null, { status: 401 })],
    [
      "session_required",
      () => Response.json({ error: "Unauthorized", code: "session_required" }, { status: 401 }),
    ],
  ])("does not exchange or retry on %s", async (_name, makeResponse) => {
    mocks.fetchBidApi.mockResolvedValueOnce(makeResponse());

    const response = await GET(request(), context);

    expect(response.status).toBe(401);
    expect(mocks.resourceToken).toHaveBeenCalledOnce();
    expect(mocks.fetchBidApi).toHaveBeenCalledOnce();
  });

  it("retries a mutation once, with the same method and the same body bytes, and never loops", async () => {
    mocks.resourceToken
      .mockResolvedValueOnce({ token: "cached-token", session: { kind: "authenticated" } })
      .mockResolvedValueOnce({ token: "fresh-token", session: { kind: "authenticated" } });
    mocks.fetchBidApi.mockImplementation(async () => keyUnknown());
    const payload = JSON.stringify({ a: 1, note: "caf\u00e9 \u20ac" });
    const post = new NextRequest("https://lax.bid/api/bff/users/me", {
      method: "PATCH",
      headers: { origin: "https://lax.bid", "content-type": "application/json" },
      body: payload,
    });

    const response = await PATCH(post, context);

    expect(response.status).toBe(401);
    expect(mocks.resourceToken).toHaveBeenCalledTimes(2);
    expect(mocks.fetchBidApi).toHaveBeenCalledTimes(2);
    const [first, second] = mocks.fetchBidApi.mock.calls.map(([, init]) => init as RequestInit);
    expect(first?.method).toBe("PATCH");
    expect(second?.method).toBe("PATCH");
    expect(Buffer.from(first?.body as Buffer).toString("utf8")).toBe(payload);
    expect(Buffer.from(second?.body as Buffer).equals(Buffer.from(first?.body as Buffer))).toBe(
      true,
    );
    expect((first?.headers as Headers).get("authorization")).toBe("Bearer cached-token");
    expect((second?.headers as Headers).get("authorization")).toBe("Bearer fresh-token");
  });

  it("retries on an expired token the same way", async () => {
    mocks.resourceToken
      .mockResolvedValueOnce({ token: "cached-token", session: { kind: "authenticated" } })
      .mockResolvedValueOnce({ token: "fresh-token", session: { kind: "authenticated" } });
    mocks.fetchBidApi
      .mockResolvedValueOnce(
        Response.json({ error: "Unauthorized", code: "token_expired" }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }));

    const response = await GET(request(), context);

    expect(response.status).toBe(200);
    expect(mocks.fetchBidApi).toHaveBeenCalledTimes(2);
  });

  it.each([
    [new mocks.BidBffSessionRequiredError(), 401, "session_required"],
    [new Error("refresh lock unavailable"), 503, "identity_unavailable"],
  ])("maps force-exchange failure to %i", async (error, status, code) => {
    mocks.fetchBidApi.mockResolvedValueOnce(keyUnknown());
    mocks.resourceToken
      .mockResolvedValueOnce({ token: "cached-token", session: { kind: "authenticated" } })
      .mockRejectedValueOnce(error);

    const response = await GET(request(), context);

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error: code });
    expect(mocks.fetchBidApi).toHaveBeenCalledOnce();
  });

  describe("the public server time", () => {
    const timeContext = { params: Promise.resolve({ path: ["time"] }) };
    const timeRequest = (visitor: string) =>
      new NextRequest("https://lax.bid/api/bff/time", { headers: { "x-test-visitor": visitor } });

    it("is answered with no token exchange, even for a signed-in visitor", async () => {
      await GET(timeRequest("203.0.113.7"), timeContext);
      expect(mocks.resourceToken).not.toHaveBeenCalled();
      const [, init] = mocks.fetchBidApi.mock.calls[0] ?? [];
      expect((init.headers as Headers).get("authorization")).toBeNull();
    });

    it("sends each visitor's own address, so two visitors do not share a rate limit", async () => {
      await GET(timeRequest("203.0.113.7"), timeContext);
      await GET(timeRequest("198.51.100.9"), timeContext);
      const addresses = mocks.fetchBidApi.mock.calls.map(([, init]) =>
        (init.headers as Headers).get("x-lax-client-ip"),
      );
      expect(addresses).toEqual(["203.0.113.7", "198.51.100.9"]);
    });
  });

  describe("the visitor address on every other path", () => {
    const bidContext = { params: Promise.resolve({ path: ["bids"] }) };
    const bid = (headers: Record<string, string>) =>
      new NextRequest("https://lax.bid/api/bff/bids", {
        method: "POST",
        headers: { origin: "https://lax.bid", "content-type": "application/json", ...headers },
        body: JSON.stringify({ lotId: "lot-1", amount: 100 }),
      });
    const forwarded = () =>
      mocks.fetchBidApi.mock.calls.map(([, init]) => {
        const headers = init.headers as Headers;
        return [headers.get("x-lax-client-ip"), headers.get("x-lax-client-ip-token")];
      });

    it("sends each bidder's own address, so two visitors' bids do not share a rate limit", async () => {
      await POST(bid({ "x-test-visitor": "203.0.113.7" }), bidContext);
      await POST(bid({ "x-test-visitor": "198.51.100.9" }), bidContext);
      expect(forwarded()).toEqual([
        ["203.0.113.7", "t"],
        ["198.51.100.9", "t"],
      ]);
    });

    it("sends the visitor's address on signed-in reads", async () => {
      await GET(
        new NextRequest("https://lax.bid/api/bff/users/me", {
          headers: { "x-test-visitor": "203.0.113.7" },
        }),
        context,
      );
      expect(forwarded()).toEqual([["203.0.113.7", "t"]]);
    });

    it("never passes on a client-ip header or token the browser sent itself", async () => {
      await POST(
        bid({ "x-lax-client-ip": "192.0.2.1", "x-lax-client-ip-token": "forged" }),
        bidContext,
      );
      expect(forwarded()).toEqual([[null, null]]);
    });
  });
});
