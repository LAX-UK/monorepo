import { describe, expect, it } from "vitest";
import { EMPTY_HOSTED_AUTH_CAPABILITIES, hostedAuthViewFromSearch } from "../view.js";
import { buildHostedLoginHtml } from "./login.js";
import { buildHostedSignUpHtml } from "./sign-up.js";

const capabilities = {
  ...EMPTY_HOSTED_AUTH_CAPABILITIES,
  googleEnabled: true,
  appleEnabled: true,
  bidOrigin: "https://lax.bid",
};

const BID =
  "response_type=code&client_id=lax-bid-web&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Flax-bid-web&state=s&code_challenge=c&code_challenge_method=S256";
const MARKER = 'data-sign-up-via="lax_auctions"';

const view = (query: string, emailFirst = true) =>
  hostedAuthViewFromSearch(query, { ...capabilities, emailFirst });

describe("sign-up marker on the hosted pages", () => {
  it("is on the sign-in (both layouts) and sign-up pages for the LAX Auctions context", () => {
    const query = `${BID}&hosted_context=auctions`;
    expect(buildHostedLoginHtml(view(query, true))).toContain(MARKER);
    expect(buildHostedLoginHtml(view(query, false))).toContain(MARKER);
    expect(buildHostedSignUpHtml(view(query))).toContain(MARKER);
  });

  it.each([
    ["no context", BID],
    ["another listed context", `${BID}&hosted_context=sell`],
    ["an unlisted context", `${BID}&hosted_context=x`],
    // The context is trusted only for Bid's own resumable request.
    ["a forged context on another product", "client_id=lax-shop-web&hosted_context=auctions"],
    [
      "a forged context without a registered return address",
      "client_id=lax-bid-web&hosted_context=auctions",
    ],
  ])("is absent for %s", (_name, query) => {
    expect(buildHostedLoginHtml(view(query, true))).not.toContain("data-sign-up-via");
    expect(buildHostedLoginHtml(view(query, false))).not.toContain("data-sign-up-via");
    expect(buildHostedSignUpHtml(view(query))).not.toContain("data-sign-up-via");
  });
});
