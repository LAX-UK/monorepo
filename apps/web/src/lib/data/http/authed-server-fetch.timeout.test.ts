import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./hc-server", () => ({ getServerApiBase: () => "http://api.test" }));
vi.mock("./server-request-headers", () => ({
  // Getting the token and headers takes longer than the request's own timeout.
  buildAuthedSsrHeaders: async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return new Headers({ authorization: "Bearer t" });
  },
}));

const { authedServerFetch } = await import("./authed-server-fetch");

afterEach(() => vi.unstubAllGlobals());

describe("authedServerFetch timeoutMs", () => {
  it("counts the timeout from when the request is sent, not from the token wait", async () => {
    let signalAtSend: AbortSignal | undefined;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      signalAtSend = init.signal as AbortSignal;
      return new Response("{}");
    });
    await authedServerFetch("/legal-entities/me", { timeoutMs: 30 });
    expect(signalAtSend?.aborted).toBe(false);
  });
});
