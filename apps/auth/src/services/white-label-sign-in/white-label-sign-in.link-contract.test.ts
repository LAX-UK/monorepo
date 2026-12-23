import { Buffer } from "node:buffer";
import {
  AUCTIONS_SIGN_IN_AUTHORISE_PATH,
  buildAuctionsSignInFirstUrl,
} from "@auction/identity-contracts/auctions-sign-in";
import { describe, expect, it } from "vitest";
import type { AtgSsoConfig } from "./white-label-sign-in.config.js";
import { parseAuthoriseParams } from "./white-label-sign-in.params.js";

// Bid's Register and Bid buttons build this link; the authorise route must accept it as is.
describe("the sign-in-first link and the authorise parser", () => {
  const config: AtgSsoConfig = {
    signingKey: Buffer.from("test-signing-key-test-signing-key"),
    issuer: "LAX2026SSO",
    tenantId: "auctions.lax.bid",
    identityUrl: new URL("https://identity.example"),
    authoriseUrl: new URL(AUCTIONS_SIGN_IN_AUTHORISE_PATH, "https://account.lax.bid"),
    returnHosts: new Set(["auctions.lax.bid"]),
    bidOrigin: "https://lax.bid",
    tokenLifetimeSec: 1800,
  };

  it.each(["/auctions/9846/laxc10004", "/auctions/9846/laxc10004?lot=3", "/"])(
    "is accepted, landing on %s",
    (returnPath) => {
      const link = buildAuctionsSignInFirstUrl({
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
