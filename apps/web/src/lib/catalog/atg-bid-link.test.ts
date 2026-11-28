import { Buffer } from "node:buffer";
import { AUCTIONS_SIGN_IN_AUTHORISE_PATH } from "@auction/identity-contracts/auctions-sign-in";
import { ATG_SSO_AUTHORISE_PATH, buildAtgSignInFirstUrl } from "@auction/validators";
import { afterEach, describe, expect, it, vi } from "vitest";
// The sign-in service's own reader: a link that passes it is one the service will act on.
import { parseAuthoriseParams } from "../../../../auth/src/services/white-label-sign-in/white-label-sign-in.params";

vi.mock("server-only", () => ({}));

import { atgBidHref, atgSignInFirstEnabled } from "./atg-bid-link";

const SALE_LINK = "https://auctions.lax.bid/auctions/9846/laxc10004";

afterEach(() => vi.unstubAllEnvs());

describe("atgBidHref with sign-in first off", () => {
  it("opens the sale's page when staff have set it", () => {
    expect(atgBidHref({ atgWhiteLabelUrl: SALE_LINK })).toBe(SALE_LINK);
  });

  it("falls back to the White Label home when there is no link", () => {
    expect(atgBidHref({})).toBe("https://auctions.lax.bid/");
    expect(atgBidHref()).toBe("https://auctions.lax.bid/");
  });

  it("ignores a stored link that is not on the White Label host", () => {
    expect(atgBidHref({ atgWhiteLabelUrl: "https://evil.example/auctions/1/x" })).toBe(
      "https://auctions.lax.bid/",
    );
  });

  it("follows the configured White Label host", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "https://lax-preview.example.net");
    expect(atgBidHref({ atgWhiteLabelUrl: SALE_LINK })).toBe("https://lax-preview.example.net/");
  });
});

describe("atgBidHref with sign-in first on", () => {
  it("is off unless the flag is exactly true", () => {
    expect(atgSignInFirstEnabled()).toBe(false);
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "yes");
    expect(atgSignInFirstEnabled()).toBe(false);
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    expect(atgSignInFirstEnabled()).toBe(true);
  });

  it("goes through the authorise address and lands on the sale's page", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("OIDC_ISSUER_URL", "https://account.lax.bid");
    const url = new URL(atgBidHref({ atgWhiteLabelUrl: SALE_LINK }));
    expect(`${url.origin}${url.pathname}`).toBe("https://account.lax.bid/account/authorise/");
    expect(url.searchParams.get("tenantId")).toBe("auctions.lax.bid");
    expect(url.searchParams.get("redirectUrl")).toBe(
      "/External/Callback?tenantId=auctions.lax.bid",
    );
    expect(url.searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });

  it("lands on the home when no sale link is known", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("OIDC_ISSUER_URL", "https://account.lax.bid");
    expect(new URL(atgBidHref({})).searchParams.get("returnUrl")).toBe("/");
  });
});

describe("the sign-in-first link and the sign-in service", () => {
  const config: Parameters<typeof parseAuthoriseParams>[1] = {
    signingKey: Buffer.from("test-signing-key-test-signing-key"),
    issuer: "LAX2026SSO",
    tenantId: "auctions.lax.bid",
    identityUrl: new URL("https://identity.example"),
    authoriseUrl: new URL(AUCTIONS_SIGN_IN_AUTHORISE_PATH, "https://account.lax.bid"),
    returnHosts: new Set(["auctions.lax.bid"]),
    bidOrigin: "https://lax.bid",
    tokenLifetimeSec: 1800,
  };

  it("uses the path the service serves", () => {
    expect(ATG_SSO_AUTHORISE_PATH).toBe(AUCTIONS_SIGN_IN_AUTHORISE_PATH);
  });

  it.each(["/auctions/9846/laxc10004", "/auctions/9846/laxc10004?lot=3", "/"])(
    "is accepted by the service's own parser, landing on %s",
    (returnPath) => {
      const link = buildAtgSignInFirstUrl({
        authBaseUrl: config.authoriseUrl.origin,
        tenantId: config.tenantId,
        returnPath,
      });
      expect(new URL(link).pathname).toBe(config.authoriseUrl.pathname);
      expect(
        parseAuthoriseParams(Object.fromEntries(new URL(link).searchParams), config),
      ).toMatchObject({
        ok: true,
        params: { tenantId: "auctions.lax.bid", returnUrl: returnPath },
      });
    },
  );
});
