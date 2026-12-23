import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/events", () => ({ trackSilentSignInResult: track }));

async function mount() {
  vi.resetModules();
  const { SilentSignInResultEmitter } = await import("./silent-sign-in-result.client");
  render(<SilentSignInResultEmitter />);
}

function setCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/`;
}

beforeEach(() => {
  track.mockClear();
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; path=/`;
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("SilentSignInResultEmitter cookie name", () => {
  it("reads and clears `bid_sso_result` when no prefix is set", async () => {
    setCookie("other", "1");
    setCookie("bid_sso_result", "guest");
    await mount();
    expect(track).toHaveBeenCalledWith({ strategy: "redirect", outcome: "guest" });
    expect(document.cookie).not.toContain("bid_sso_result");
  });

  it("ignores another environment's cookie when a prefix is set, and reads its own", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    setCookie("bid_sso_result", "guest");
    await mount();
    expect(track).not.toHaveBeenCalled();
    setCookie("lax-test-bid_sso_result", "guest");
    await mount();
    expect(track).toHaveBeenCalledTimes(1);
    expect(document.cookie).not.toContain("lax-test-bid_sso_result");
  });

  it("does not match a longer cookie name that merely ends the same way", async () => {
    setCookie("x_bid_sso_result", "guest");
    await mount();
    expect(track).not.toHaveBeenCalled();
  });
});
