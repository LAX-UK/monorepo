import { afterEach, describe, expect, it, vi } from "vitest";
import { bindSocialSignIn, socialProviderRedirectUrl } from "./social-sign-in.js";
import type { HostedAuthApi } from "./window-auth.js";

class FakeButton {
  dataset: Record<string, string> = {};
  click: (() => Promise<void>) | undefined;
  querySelector() {
    return null;
  }
  getAttribute() {
    return "google";
  }
  addEventListener(_type: string, handler: () => Promise<void>) {
    this.click = handler;
  }
}

function setup() {
  const button = new FakeButton();
  vi.stubGlobal("HTMLButtonElement", FakeButton);
  vi.stubGlobal("document", { querySelectorAll: () => [button] });
  const postJson = vi.fn(async (_path: string, _body: Record<string, unknown>) => ({
    response: { ok: true },
    data: {},
  }));
  const auth = {
    hideStatus: vi.fn(),
    setBusy: vi.fn(),
    productHintLoginUrl: () => "https://account.example/login",
    postJson,
    continueAfterAuth: vi.fn(),
    showError: vi.fn(),
    GENERIC_NETWORK: "network",
  } as unknown as HostedAuthApi;
  return { button, postJson, auth };
}

afterEach(() => vi.unstubAllGlobals());

describe("social sign-in request", () => {
  it("carries the statement the page showed as additionalData", async () => {
    const { button, postJson, auth } = setup();
    bindSocialSignIn(auth, () => ({ legalAcceptance: { product: "art" } }));
    await button.click?.();
    expect(postJson).toHaveBeenCalledWith(
      "/api/auth/sign-in/social",
      expect.objectContaining({ additionalData: { legalAcceptance: { product: "art" } } }),
    );
  });

  it("sends no additionalData when the page shows no statement", async () => {
    const { button, postJson, auth } = setup();
    bindSocialSignIn(auth);
    await button.click?.();
    expect(postJson.mock.calls[0]?.[1]).not.toHaveProperty("additionalData");
  });
});

describe("social sign-in redirect", () => {
  it("sends the browser to the Google authorize URL the server returned", async () => {
    const { button, postJson, auth } = setup();
    const google = "https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y";
    postJson.mockResolvedValueOnce({
      response: { ok: true },
      data: { url: google, redirect: true },
    });
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    bindSocialSignIn(auth);
    await button.click?.();
    expect(assign).toHaveBeenCalledWith(google);
    expect(auth.continueAfterAuth).not.toHaveBeenCalled();
  });

  it("accepts Google and Apple authorize URLs only", () => {
    expect(socialProviderRedirectUrl({ url: "https://accounts.google.com/o/oauth2/v2/auth" })).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(socialProviderRedirectUrl({ url: "https://appleid.apple.com/auth/authorize?x=1" })).toBe(
      "https://appleid.apple.com/auth/authorize?x=1",
    );
    expect(
      socialProviderRedirectUrl({ url: "https://evil.example/accounts.google.com" }),
    ).toBeNull();
    expect(socialProviderRedirectUrl({ url: "http://accounts.google.com/o/oauth2" })).toBeNull();
    expect(
      socialProviderRedirectUrl({ url: "https://accounts.google.com.evil.example/" }),
    ).toBeNull();
    expect(socialProviderRedirectUrl({ url: "/login" })).toBeNull();
    expect(socialProviderRedirectUrl({})).toBeNull();
    expect(socialProviderRedirectUrl(null)).toBeNull();
  });

  it("falls back to the hosted continue rules for any other reply", async () => {
    const { button, auth } = setup();
    bindSocialSignIn(auth);
    await button.click?.();
    expect(auth.continueAfterAuth).toHaveBeenCalledWith({});
  });
});
