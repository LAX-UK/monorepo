import {
  ATG_SSO_AUTHORISE_PATH as BUILDER_AUTHORISE_PATH,
  buildAtgSignInFirstUrl,
} from "@auction/validators";
import { describe, expect, it } from "vitest";
import { ATG_SSO_AUTHORISE_PATH, type AtgSsoConfig } from "./config.js";
import { parseAuthoriseParams } from "./sso-params.js";

const config: AtgSsoConfig = {
  signingKey: Buffer.from("k"),
  issuer: "https://account.lax.bid",
  tenantId: "auctions.lax.bid",
  identityUrl: new URL("https://identity.example.net"),
  authoriseUrl: new URL("https://account.lax.bid/account/authorise/"),
  returnHosts: new Set(["auctions.lax.bid"]),
  webOrigin: "https://lax.bid",
  tokenLifetimeSec: 1800,
  clearOnSignOut: [],
};

function authoriseQuery(link: string): Record<string, string> {
  return Object.fromEntries(new URL(link).searchParams);
}

describe("the sign-in-first link the web app builds", () => {
  it("uses the path this service serves", () => {
    expect(BUILDER_AUTHORISE_PATH).toBe(ATG_SSO_AUTHORISE_PATH);
  });

  it.each(["/auctions/9846/laxc10004", "/auctions/9846/laxc10004?lot=3", "/"])(
    "is accepted by the authorise rules, landing on %s",
    (returnPath) => {
      const link = buildAtgSignInFirstUrl({
        authBaseUrl: config.authoriseUrl.origin,
        tenantId: config.tenantId,
        returnPath,
      });
      expect(new URL(link).pathname).toBe(config.authoriseUrl.pathname);
      const result = parseAuthoriseParams(authoriseQuery(link), config);
      expect(result).toMatchObject({
        ok: true,
        params: { tenantId: "auctions.lax.bid", returnUrl: returnPath },
      });
    },
  );
});
