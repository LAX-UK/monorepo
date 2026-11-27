import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { createUserRouteServices } from "../../container/create-user-route-services.js";
import { loadAtgSsoConfig } from "../../services/auctions-sign-in/config.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createTestUserRouteServicesInput } from "../../testing/create-test-user-route-services.js";
import { createUserRoutes } from "../users.js";

const config = loadAtgSsoConfig({
  ATG_SSO_ENABLED: true,
  ATG_SSO_SHARED_SECRET: "0123456789abcdef0123456789abcdef", // gitleaks:allow (test fixture)
  ATG_SSO_SECRET_ENCODING: "utf8",
  ATG_SSO_ISSUER: "LAX2026SSO",
  ATG_SSO_TENANT_ID: "lax-tenant",
  ATG_SSO_IDENTITY_URL: "https://identity.example.net",
  ATG_SSO_RETURN_HOSTS: ["auctions.lax.bid"],
  OIDC_ISSUER_URL: "https://auth.lax.bid",
});

const request = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/",
};

function app(opts: { enabled: boolean; profile?: Record<string, unknown> }) {
  const profileService = {
    getProfile: vi.fn(async () => ({
      email: "jane@example.com",
      emailVerified: true,
      firstName: "Jane",
      lastName: "Smith",
      mobile: "+447400123456",
      mobileCountry: "GB",
      phoneNumber: null,
      phoneNumberVerified: false,
      suspended: false,
      deletionRequestedAt: null,
      ...opts.profile,
    })),
    updateProfile: vi.fn(async () => undefined),
  };
  const userRoutes = createUserRouteServices(
    createTestUserRouteServicesInput({
      profileService: profileService as never,
      auctionsSignIn: opts.enabled ? config : null,
    }),
  );
  const container = {
    env: {},
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    userRoutes,
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi
      .fn()
      .mockResolvedValue({ id: "u1", role: "client", scopes: ["bid.read", "bid.write"] }),
  };
  const hono = new Hono();
  hono.route("/users", createUserRoutes(container, authenticator));
  return { hono, profileService };
}

function post(hono: Hono, path: string, method: string, body: unknown) {
  return hono.request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /users/me/auctions-sign-in", () => {
  it("is 404 while the feature is off", async () => {
    const { hono } = app({ enabled: false });
    expect((await post(hono, "/users/me/auctions-sign-in", "POST", request)).status).toBe(404);
  });

  it("returns the platform redirect, never cached", async () => {
    const { hono } = app({ enabled: true });
    const res = await post(hono, "/users/me/auctions-sign-in", "POST", request);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { data: { status: string; location: string } };
    expect(body.data.status).toBe("ready");
    expect(body.data.location.startsWith("https://identity.example.net/signin-sso?jwt=")).toBe(
      true,
    );
  });

  it("reports missing details", async () => {
    const { hono } = app({ enabled: true, profile: { lastName: null } });
    const res = await post(hono, "/users/me/auctions-sign-in", "POST", request);
    expect(await res.json()).toEqual({
      data: { status: "details_required", missing: ["lastName"], emailUnusable: false },
    });
  });

  it("refuses a foreign return address", async () => {
    const { hono } = app({ enabled: true });
    const res = await post(hono, "/users/me/auctions-sign-in", "POST", {
      ...request,
      returnUrl: "https://evil.example/",
    });
    expect(res.status).toBe(400);
  });
});

describe("PUT /users/me/auctions-sign-in/details", () => {
  it("saves normalised details to the Bid profile", async () => {
    const { hono, profileService } = app({ enabled: true });
    const res = await post(hono, "/users/me/auctions-sign-in/details", "PUT", {
      firstName: " Jane ",
      lastName: "Smith",
      phone: { country: "GB", number: "07400 123456" },
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(profileService.updateProfile).toHaveBeenCalledWith("u1", {
      firstName: "Jane",
      lastName: "Smith",
      mobile: "+447400123456",
      mobileCountry: "GB",
    });
  });

  it("rejects values the platform would refuse", async () => {
    const { hono, profileService } = app({ enabled: true });
    const res = await post(hono, "/users/me/auctions-sign-in/details", "PUT", {
      firstName: "Jane & Co",
      lastName: "Smith",
      phone: { country: "GB", number: "07400 123456" },
    });
    expect(res.status).toBe(400);
    expect(profileService.updateProfile).not.toHaveBeenCalled();
  });
});
