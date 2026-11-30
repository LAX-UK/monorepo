import { OidcClientKind, REGISTERED_OIDC_CLIENTS } from "@auction/identity-contracts";
import { describe, expect, it } from "vitest";
import {
  assertBackchannelLogoutUriAllowed,
  buildOidcClientMetadata,
  hashOidcClientSecret,
  oidcClientSecretEnvName,
  planOidcClientRegistrations,
} from "./oidc-client-registration.js";

describe("OIDC client provisioning", () => {
  it("uses Better Auth's SHA-256 base64url client-secret format", () => {
    expect(hashOidcClientSecret("client-secret")).toBe(
      "_c6OSmW3DRhr13y6LgxYDc8cZJfanxtw7thJSX4fi6I",
    );
  });

  it("persists resource and scope policy for the promoted Shop client", () => {
    expect(JSON.parse(buildOidcClientMetadata("lax-shop-web"))).toEqual({
      allowedScopes: [
        "openid",
        "profile",
        "email",
        "offline_access",
        "phone",
        "shop.read",
        "shop.write",
      ],
      allowedResources: ["lax-shop-api"],
      pkceRequired: true,
      postLogoutRedirectUris: [
        "http://localhost:3010/",
        "http://localhost:3020/",
        "http://localhost:3020/signed-out",
        "https://shop.lax.art/",
        "https://shop.lax.art/signed-out",
        "https://test-shop.lax.bid/",
        "https://test-shop.lax.bid/signed-out",
      ],
      backchannelLogoutUri: "https://shop.lax.art/api/auth/backchannel-logout",
      backchannelLogoutSessionRequired: true,
    });
    expect(JSON.parse(buildOidcClientMetadata("lax-shop-web", "test")).backchannelLogoutUri).toBe(
      "https://test-shop.lax.bid/api/auth/backchannel-logout",
    );
  });

  it("requires HTTPS in production and permits localhost HTTP only in development", () => {
    expect(() =>
      assertBackchannelLogoutUriAllowed("http://localhost:3010/api/auth/backchannel-logout", false),
    ).not.toThrow();
    expect(() =>
      assertBackchannelLogoutUriAllowed("http://localhost:3010/api/auth/backchannel-logout", true),
    ).toThrow(/HTTPS/);
    expect(() =>
      assertBackchannelLogoutUriAllowed("http://shop.lax.art/api/auth/backchannel-logout", false),
    ).toThrow(/HTTPS/);
  });
});

const ALL_SECRETS = Object.fromEntries(
  Object.values(REGISTERED_OIDC_CLIENTS)
    .filter((client) => client.kind === OidcClientKind.Confidential)
    .map((client) => [oidcClientSecretEnvName(client.clientId), `${client.clientId}-secret`]),
);
const BID_AND_ACCOUNT_SECRETS = {
  OIDC_CLIENT_SECRET_LAX_BID_WEB: "bid-secret",
  OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB: "account-secret",
};
const SHOP_AND_ART = "lax-shop-web, lax-art-web,lax-shop-admin";

function byId(plan: ReturnType<typeof planOidcClientRegistrations>) {
  return Object.fromEntries(plan.registrations.map((row) => [row.clientId, row]));
}

describe("OIDC client registration plan", () => {
  it("registers every client enabled with its hashed secret", () => {
    const plan = planOidcClientRegistrations({ NODE_ENV: "production", ...ALL_SECRETS });
    expect(plan.fullRegistry).toBe(true);
    expect(plan.registrations.map((row) => row.clientId)).toEqual(
      Object.keys(REGISTERED_OIDC_CLIENTS),
    );
    expect(plan.registrations.every((row) => !row.disabled)).toBe(true);
    expect(byId(plan)["lax-bid-web"]?.clientSecret).toBe(
      hashOidcClientSecret("lax-bid-web-secret"),
    );
    expect(byId(plan)["ws-mobile"]?.clientSecret).toBeNull();
  });

  it("registers listed clients disabled, without their secrets", () => {
    const plan = planOidcClientRegistrations({
      NODE_ENV: "production",
      OIDC_DISABLED_CLIENT_IDS: SHOP_AND_ART,
      ...BID_AND_ACCOUNT_SECRETS,
    });
    const rows = byId(plan);
    expect(plan.fullRegistry).toBe(true);
    for (const id of ["lax-shop-web", "lax-art-web", "lax-shop-admin"]) {
      expect(rows[id]).toMatchObject({ disabled: true, clientSecret: null, type: "web" });
    }
    for (const id of ["lax-bid-web", "lax-account-web", "ws-mobile"]) {
      expect(rows[id]?.disabled).toBe(false);
    }
    expect(rows["lax-bid-web"]?.clientSecret).toBe(hashOidcClientSecret("bid-secret"));
  });

  it("keeps a secret supplied for a disabled client", () => {
    const plan = planOidcClientRegistrations({
      NODE_ENV: "production",
      OIDC_DISABLED_CLIENT_IDS: "lax-shop-web",
      ...ALL_SECRETS,
    });
    expect(byId(plan)["lax-shop-web"]).toMatchObject({
      disabled: true,
      clientSecret: hashOidcClientSecret("lax-shop-web-secret"),
    });
  });

  it("still refuses in production when an enabled client has no secret", () => {
    expect(() =>
      planOidcClientRegistrations({
        NODE_ENV: "production",
        OIDC_DISABLED_CLIENT_IDS: "lax-shop-web,lax-art-web",
        ...BID_AND_ACCOUNT_SECRETS,
      }),
    ).toThrow(
      "OIDC_CLIENT_SECRET_LAX_SHOP_ADMIN is required for confidential client lax-shop-admin",
    );
    expect(() =>
      planOidcClientRegistrations({
        NODE_ENV: "production",
        OIDC_DISABLED_CLIENT_IDS: SHOP_AND_ART,
        OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB: "account-secret",
      }),
    ).toThrow(/OIDC_CLIENT_SECRET_LAX_BID_WEB is required/);
  });

  it("rejects an unregistered id in the disabled list", () => {
    expect(() =>
      planOidcClientRegistrations({
        NODE_ENV: "production",
        OIDC_DISABLED_CLIENT_IDS: "lax-shop-web,lax-shopweb",
        ...ALL_SECRETS,
      }),
    ).toThrow("OIDC_DISABLED_CLIENT_IDS names unregistered clients: lax-shopweb");
  });

  it("still refuses a client subset in production", () => {
    expect(() =>
      planOidcClientRegistrations({
        NODE_ENV: "production",
        OIDC_CLIENT_IDS: "lax-bid-web",
        ...ALL_SECRETS,
      }),
    ).toThrow(/OIDC_CLIENT_IDS is not allowed in production/);
  });

  it("allows a subset outside production, which retires nothing", () => {
    const plan = planOidcClientRegistrations({
      NODE_ENV: "development",
      OIDC_CLIENT_IDS: "lax-bid-web",
      OIDC_CLIENT_SECRET_LAX_BID_WEB: "bid-secret",
    });
    expect(plan.fullRegistry).toBe(false);
    expect(plan.registrations.map((row) => row.clientId)).toEqual(["lax-bid-web"]);
  });
});
