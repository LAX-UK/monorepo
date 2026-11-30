import { describe, expect, it } from "vitest";
import { authorizeParamsForEntry, resolveHostedAuthEntry } from "./auth-entry-intent.server.js";

describe("auth-entry-intent", () => {
  it("maps sell funnel to signup screen with create prompt", () => {
    const sellEntry = resolveHostedAuthEntry(new URLSearchParams("intent=sell"));
    expect(sellEntry).toMatchObject({ screen: "signup", funnel: "sell", reauth: false });
    expect(authorizeParamsForEntry(sellEntry)).toEqual({ prompt: "create", hostedContext: "sell" });
  });

  it("maps reauth to login prompt without hosted chrome", () => {
    const reauthEntry = resolveHostedAuthEntry(new URLSearchParams("intent=reauth"));
    expect(authorizeParamsForEntry(reauthEntry)).toEqual({ prompt: "login" });
  });

  it("parses invite and switch login", () => {
    const params = new URLSearchParams("invite=abcdefghijklmnop&switch=1&next=%2Fhome");
    expect(resolveHostedAuthEntry(params)).toMatchObject({
      inviteToken: "abcdefghijklmnop",
      forceLoginPrompt: true,
      nextPath: "/home",
      screen: "login",
    });
  });

  it("names LAX Auctions when the return path is its sign-in page", () => {
    const next = encodeURIComponent("/auctions-sign-in?tenantId=t&returnUrl=%2Flot%2F1");
    const entry = resolveHostedAuthEntry(new URLSearchParams(`next=${next}`));
    expect(authorizeParamsForEntry(entry)).toEqual({ hostedContext: "auctions" });
    const switched = resolveHostedAuthEntry(new URLSearchParams(`next=${next}&switch=1`));
    expect(authorizeParamsForEntry(switched)).toEqual({
      prompt: "login",
      hostedContext: "auctions",
    });
    const signup = resolveHostedAuthEntry(new URLSearchParams(`next=${next}&intent=signup`));
    expect(authorizeParamsForEntry(signup)).toEqual({
      prompt: "create",
      hostedContext: "auctions",
    });
  });

  it("adds no context for any other return path", () => {
    const entry = resolveHostedAuthEntry(new URLSearchParams("next=%2Fauctions-sign-in-x"));
    expect(authorizeParamsForEntry(entry)).toEqual({});
  });
});
