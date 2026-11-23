// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STEP_UP_RETURN_WINDOW_MS,
  clearStepUpReauth,
  keepStepUpDraft,
  recentStepUpReauth,
  signInAgainHref,
  startStepUpReauth,
  takeStepUpDraft,
} from "./step-up-reauth.client";

describe("step-up re-authentication in the browser", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a fresh sign-in and comes back to the page with its query", () => {
    expect(signInAgainHref("/orders/x", "?tab=refunds")).toBe(
      "/api/auth/login?reauth=1&returnTo=%2Forders%2Fx%3Ftab%3Drefunds",
    );
    expect(signInAgainHref(null)).toBe("/api/auth/login?reauth=1&returnTo=%2F");
    expect(signInAgainHref("/orders/x", "?")).toBe(
      "/api/auth/login?reauth=1&returnTo=%2Forders%2Fx",
    );
  });

  it("stamps the attempt before leaving, and the stamp lapses after the return window", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    expect(recentStepUpReauth()).toBe(false);
    startStepUpReauth("/orders/x");
    expect(assign).toHaveBeenCalledWith("/api/auth/login?reauth=1&returnTo=%2Forders%2Fx");
    expect(recentStepUpReauth()).toBe(true);
    expect(recentStepUpReauth(Date.now() + STEP_UP_RETURN_WINDOW_MS + 1)).toBe(false);
    clearStepUpReauth();
    expect(recentStepUpReauth()).toBe(false);
  });

  it("gives a kept draft back once, and not after the return window", () => {
    keepStepUpDraft("refund:o-1", { amountPence: 100 });
    expect(takeStepUpDraft("refund:o-1")).toEqual({ amountPence: 100 });
    expect(takeStepUpDraft("refund:o-1")).toBeNull();

    keepStepUpDraft("refund:o-1", { amountPence: 100 });
    expect(takeStepUpDraft("refund:o-1", Date.now() + STEP_UP_RETURN_WINDOW_MS + 1)).toBeNull();
    expect(takeStepUpDraft("refund:o-2")).toBeNull();
  });

  it("works without storage, it just cannot remember", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    startStepUpReauth("/orders/x");
    expect(assign).toHaveBeenCalledOnce();
    expect(recentStepUpReauth()).toBe(false);
    keepStepUpDraft("k", { a: 1 });
    expect(takeStepUpDraft("k")).toBeNull();
  });
});
