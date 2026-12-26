import { describe, expect, it, vi } from "vitest";
import {
  isCaptchaRequiredPayload,
  shouldRenderTurnstile,
  submitEnabled,
  waitForToken,
} from "./turnstile.js";

describe("hosted Turnstile gating", () => {
  it("renders the challenge only after captcha_required when a site key exists", () => {
    expect(isCaptchaRequiredPayload({ code: "captcha_required" })).toBe(true);
    expect(shouldRenderTurnstile({ captchaRequired: true, siteKey: "site-key" })).toBe(true);
    expect(shouldRenderTurnstile({ captchaRequired: true, siteKey: null })).toBe(false);
    expect(shouldRenderTurnstile({ captchaRequired: false, siteKey: "site-key" })).toBe(false);
  });

  it("disables submit after captcha_required until a token is present", () => {
    expect(submitEnabled({ captchaRequired: false, token: "" })).toBe(true);
    expect(submitEnabled({ captchaRequired: true, token: "" })).toBe(false);
    expect(submitEnabled({ captchaRequired: true, token: "tok" })).toBe(true);
  });
});

describe("waitForToken", () => {
  function source(initial = "") {
    let token = initial;
    const listeners = new Set<(token: string) => void>();
    return {
      current: () => token,
      subscribe: (listener: (token: string) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      emit(next: string) {
        token = next;
        for (const listener of [...listeners]) listener(next);
      },
      listeners,
    };
  }

  it("answers at once when a token is already there", async () => {
    const s = source("tok");
    await expect(waitForToken({ ...s, timeoutMs: 1000 })).resolves.toBe("tok");
  });

  it("waits for the check to finish, ignoring a cleared token", async () => {
    const s = source();
    const pending = waitForToken({ ...s, timeoutMs: 1000 });
    s.emit("");
    s.emit("fresh");
    await expect(pending).resolves.toBe("fresh");
    expect(s.listeners.size).toBe(0);
  });

  it("gives up with an empty token after the timeout", async () => {
    vi.useFakeTimers();
    try {
      const s = source();
      const pending = waitForToken({ ...s, timeoutMs: 500 });
      await vi.advanceTimersByTimeAsync(500);
      await expect(pending).resolves.toBe("");
      expect(s.listeners.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
