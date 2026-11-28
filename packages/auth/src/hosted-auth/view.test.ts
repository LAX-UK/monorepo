import { describe, expect, it } from "vitest";
import { parseHostedAuthFlow } from "./flow-context.js";
import {
  EMPTY_HOSTED_AUTH_CAPABILITIES,
  buildHostedAuthPageConfig,
  hostedAuthViewFromSearch,
  resolveHostedProductBackLink,
} from "./view.js";

describe("buildHostedAuthPageConfig", () => {
  it("uses the art origin restart URL for lax-art-web", () => {
    const config = buildHostedAuthPageConfig(
      {
        clientId: "lax-art-web",
        product: "art",
        audience: "customer",
        continuationQuery: "",
        authorizeResumePath: null,
        loginPath: "/login?client_id=lax-art-web",
        allowedRedirectOrigins: ["http://localhost:3051"],
      },
      EMPTY_HOSTED_AUTH_CAPABILITIES,
    );
    expect(config.restartUrl).toBe("http://localhost:3050/login");
  });

  it("points LAX Account's contact link at the family contact page on Bid", () => {
    const flow = parseHostedAuthFlow(new URLSearchParams("client_id=lax-account-web"));
    const config = buildHostedAuthPageConfig(flow, {
      ...EMPTY_HOSTED_AUTH_CAPABILITIES,
      bidOrigin: "https://lax.bid/",
    });
    expect(config.contactUrl).toBe("https://lax.bid/contact");
  });

  it.each([
    ["lax-shop-web", "https://shop.lax.test/contact"],
    ["lax-shop-admin", "https://shop.lax.test/contact"],
    ["lax-art-web", "https://lax.art.test/contact"],
    ["lax-bid-web", "https://lax.bid/contact"],
    ["lax-account-web", "https://lax.bid/contact"],
    ["not-a-client", "https://lax.bid/contact"],
  ])("sends %s's contact link to %s", (clientId, expected) => {
    const flow = parseHostedAuthFlow(new URLSearchParams(`client_id=${clientId}`));
    const config = buildHostedAuthPageConfig(flow, {
      ...EMPTY_HOSTED_AUTH_CAPABILITIES,
      shopOrigin: "https://shop.lax.test/",
      artOrigin: "https://lax.art.test",
      bidOrigin: "https://lax.bid/",
    });
    expect(config.contactUrl).toBe(expected);
  });
});

describe("two-factor path", () => {
  it("carries the authorize request so the challenge can resume the product's sign-in", () => {
    const flow = parseHostedAuthFlow(
      new URLSearchParams(
        "response_type=code&client_id=lax-shop-web&redirect_uri=http://localhost:3010/auth/callback&scope=openid&state=abc&nonce=def&code_challenge=c&code_challenge_method=S256",
      ),
    );
    const config = buildHostedAuthPageConfig(flow, EMPTY_HOSTED_AUTH_CAPABILITIES);
    expect(config.twoFactorPath).toMatch(/^\/two-factor\?client_id=lax-shop-web&/);
    expect(config.twoFactorPath).toContain("state=abc");
  });
});

describe("resolveHostedProductBackLink", () => {
  const bid =
    "response_type=code&client_id=lax-bid-web&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Flax-bid-web&state=s&code_challenge=c&code_challenge_method=S256";
  const link = (query: string, auctionsOrigin?: string) =>
    resolveHostedProductBackLink(
      hostedAuthViewFromSearch(query, {
        ...EMPTY_HOSTED_AUTH_CAPABILITIES,
        ...(auctionsOrigin ? { auctionsOrigin } : {}),
      }),
    );

  it("goes back to LAX Bid by default", () => {
    expect(link(bid)).toEqual({ href: "http://localhost:3000", label: "Back to LAX Bid" });
  });

  it("goes back to LAX Auctions when the person came from it", () => {
    expect(link(`${bid}&hosted_context=auctions`, "https://auctions.lax.bid/")).toEqual({
      href: "https://auctions.lax.bid",
      label: "Back to LAX Auctions",
    });
  });

  it("offers no way back to LAX Auctions when it is not connected", () => {
    expect(link(`${bid}&hosted_context=auctions`)).toBeNull();
  });
});
