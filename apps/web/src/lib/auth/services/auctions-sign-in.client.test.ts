import { afterEach, describe, expect, it, vi } from "vitest";

const browserFetch = vi.fn();
vi.mock("@/lib/data/http/hc-browser", () => ({
  browserApiBase: () => "/api/bff",
  browserFetch: (...args: unknown[]) => browserFetch(...args),
}));

import { saveAuctionsSignInDetails } from "./auctions-sign-in.client";

const details = { firstName: "Jane", lastName: "Smith", phone: { country: "GB", number: "07400" } };

afterEach(() => browserFetch.mockReset());

describe("saveAuctionsSignInDetails", () => {
  it("is ok when the save worked", async () => {
    browserFetch.mockResolvedValue(new Response("{}", { status: 200 }));
    expect(await saveAuctionsSignInDetails(details)).toEqual({ ok: true });
  });

  it("reports a session that ended, so the page can ask them to sign in", async () => {
    browserFetch.mockResolvedValue(new Response("{}", { status: 401 }));
    expect(await saveAuctionsSignInDetails(details)).toEqual({ ok: false, reason: "signed_out" });
  });

  it.each([[new Response("{}", { status: 500 })], [null]])(
    "asks them to try again for any other failure",
    async (response) => {
      if (response) browserFetch.mockResolvedValue(response);
      else browserFetch.mockRejectedValue(new Error("offline"));
      expect(await saveAuctionsSignInDetails(details)).toEqual({
        ok: false,
        reason: "failed",
        message: "We couldn't save your details. Try again.",
      });
    },
  );
});
