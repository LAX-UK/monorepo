import { LAX_AUCTIONS_SIGN_IN_PATH } from "@auction/identity-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HttpLaxAuctionsSignInRecorder,
  LAX_AUCTIONS_SIGN_IN_RECORD_TIMEOUT_MS,
} from "./http-lax-auctions-sign-in-recorder.js";

const SECRET = "identity-machine-secret-at-least-32-characters"; // gitleaks:allow (test fixture)

function createRecorder(fetch: typeof globalThis.fetch | undefined, overrides = {}) {
  const warn = vi.fn();
  const recorder = new HttpLaxAuctionsSignInRecorder(
    {
      baseUrl: "http://api.internal/",
      clientId: "auth-service",
      clientSecret: SECRET,
      fetch,
      ...overrides,
    },
    { warn },
  );
  return { recorder, warn };
}

async function settle() {
  await vi.advanceTimersByTimeAsync(LAX_AUCTIONS_SIGN_IN_RECORD_TIMEOUT_MS + 1);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("HttpLaxAuctionsSignInRecorder", () => {
  it("posts the subject id to Bid with the machine credentials and logs nothing on success", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const { recorder, warn } = createRecorder(fetch);

    expect(recorder.record("subject-1")).toBeUndefined();
    await settle();

    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `http://api.internal${LAX_AUCTIONS_SIGN_IN_PATH}`,
      expect.objectContaining({
        method: "POST",
        headers: {
          "x-identity-client-id": "auth-service",
          "x-identity-client-secret": SECRET,
          "content-type": "application/json",
        },
        body: JSON.stringify({ subjectId: "subject-1" }),
      }),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns before the call finishes", () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockReturnValue(new Promise(() => undefined));
    const { recorder } = createRecorder(fetch);
    expect(() => recorder.record("subject-1")).not.toThrow();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("gives up after two seconds when Bid hangs and logs a timeout cause", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const { recorder, warn } = createRecorder(fetch as unknown as typeof globalThis.fetch);

    recorder.record("subject-1");
    await vi.advanceTimersByTimeAsync(LAX_AUCTIONS_SIGN_IN_RECORD_TIMEOUT_MS - 1);
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { cause: "timeout" },
      "lax_auctions_sign_in_record_failed",
    );
  });

  it("logs the cause for network failures, refusals and missing configuration, never throwing", async () => {
    vi.useFakeTimers();
    const network = createRecorder(vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")));
    const refused = createRecorder(vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    const unconfigured = createRecorder(vi.fn(), { baseUrl: undefined });

    for (const { recorder } of [network, refused, unconfigured]) {
      expect(() => recorder.record("subject-1")).not.toThrow();
    }
    await settle();

    expect(network.warn).toHaveBeenCalledWith({ cause: "network" }, expect.any(String));
    expect(refused.warn).toHaveBeenCalledWith(
      { cause: "rejected", status: 503 },
      expect.any(String),
    );
    expect(unconfigured.warn).toHaveBeenCalledWith({ cause: "not_configured" }, expect.any(String));
  });

  it("keeps the subject, the secret and error text out of every log", async () => {
    vi.useFakeTimers();
    const { recorder, warn } = createRecorder(
      vi.fn().mockRejectedValue(new Error("failed for subject-1")),
    );
    recorder.record("subject-1");
    await settle();

    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain("subject-1");
    expect(logged).not.toContain(SECRET);
  });

  it("does not throw even when the logger does", async () => {
    vi.useFakeTimers();
    const { recorder, warn } = createRecorder(vi.fn().mockRejectedValue(new Error("x")));
    warn.mockImplementation(() => {
      throw new Error("log down");
    });
    expect(() => recorder.record("subject-1")).not.toThrow();
    await settle();
    expect(warn).toHaveBeenCalled();
  });
});
