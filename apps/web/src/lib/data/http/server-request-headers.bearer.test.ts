import { BearerUnavailableError } from "@/lib/data/http/bearer-unavailable-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let sessionId: string | null = "session-1";
const resourceToken = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({}),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/bff/session-cookie.server", () => ({
  readBidSessionIdFromStore: () => sessionId,
}));
vi.mock("@/lib/bff/token-service.server", () => ({
  BidBffTokenService: class {
    resourceToken = resourceToken;
  },
}));
vi.mock("@/lib/bff/config.server", () => ({ BID_API_AUDIENCE: "bid-api" }));
let sessionUser: { role: string; staffRoles: string[] } | null = null;
const getActingLegalEntityHeader = vi.fn(async () => ({ "x-legal-entity-id": "acc-1" }));
vi.mock("@/lib/data/http/session.server", () => ({
  getServerSessionUser: async () => sessionUser,
}));
vi.mock("@/lib/legal-entity/acting-context.server", () => ({
  getActingLegalEntityHeader: (...args: unknown[]) => getActingLegalEntityHeader(...(args as [])),
  viewSessionCookieForRequest: async () => null,
}));

const { withActingLegalEntity, withBidApiBearer } = await import("./server-request-headers");

beforeEach(() => {
  sessionId = "session-1";
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resourceToken.mockReset();
});

describe("withBidApiBearer", () => {
  it("adds the token and reports that it was sent", async () => {
    resourceToken.mockResolvedValue({ token: "t-1" });
    const observe = vi.fn();
    const headers = new Headers();
    await withBidApiBearer({ required: true, observe })(headers);
    expect(headers.get("authorization")).toBe("Bearer t-1");
    expect(observe).toHaveBeenCalledWith({ tokenSent: true, tokenWaitMs: expect.any(Number) });
  });

  it("leaves an optional request anonymous when the token fails, and logs it", async () => {
    resourceToken.mockRejectedValue(new Error("issuer down"));
    const headers = new Headers();
    await withBidApiBearer()(headers);
    expect(headers.has("authorization")).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it("refuses to go anonymous when the token is required and fails", async () => {
    resourceToken.mockRejectedValue(new Error("issuer down"));
    await expect(withBidApiBearer({ required: true })(new Headers())).rejects.toMatchObject({
      name: "BearerUnavailableError",
      why: "token_error",
    });
  });

  it("refuses when the token is required and there is no session", async () => {
    sessionId = null;
    await expect(withBidApiBearer({ required: true })(new Headers())).rejects.toBeInstanceOf(
      BearerUnavailableError,
    );
  });

  it("stops waiting for a token that is stuck behind a lock", async () => {
    vi.useFakeTimers();
    resourceToken.mockReturnValue(new Promise(() => {}));
    const outcome = Promise.resolve(
      withBidApiBearer({ required: true, tokenWaitMs: 4_000 })(new Headers()),
    ).then(
      () => "sent",
      (error: BearerUnavailableError) => error.why,
    );
    await vi.advanceTimersByTimeAsync(4_001);
    await expect(outcome).resolves.toBe("token_timeout");
  });
});

describe("withActingLegalEntity", () => {
  it("looks up no accounts for a signed-out request", async () => {
    sessionUser = null;
    getActingLegalEntityHeader.mockClear();
    const headers = new Headers();
    await withActingLegalEntity()(headers);
    expect(getActingLegalEntityHeader).not.toHaveBeenCalled();
    expect(headers.has("x-legal-entity-id")).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("sends the acting account header for a signed-in request", async () => {
    sessionUser = { role: "client", staffRoles: [] };
    const headers = new Headers();
    await withActingLegalEntity()(headers);
    expect(headers.get("x-legal-entity-id")).toBe("acc-1");
  });
});
