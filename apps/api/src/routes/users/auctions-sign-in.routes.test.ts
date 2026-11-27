import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { createUserRouteServices } from "../../container/create-user-route-services.js";
import { ProfileAuctionsSignInAccounts } from "../../services/auctions-sign-in/profile-accounts.adapter.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createTestUserRouteServicesInput } from "../../testing/create-test-user-route-services.js";
import { createUserRoutes } from "../users.js";

function app() {
  const profileService = {
    getProfile: vi.fn(),
    updateProfile: vi.fn(async () => undefined),
  };
  const userRoutes = createUserRouteServices(
    createTestUserRouteServicesInput({
      profileService: profileService as never,
      auctionsSignInDetails: new ProfileAuctionsSignInAccounts(profileService as never),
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

function put(hono: Hono, body: unknown) {
  return hono.request("/users/me/auctions-sign-in/details", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PUT /users/me/auctions-sign-in/details", () => {
  it("saves normalised details to the Bid profile", async () => {
    const { hono, profileService } = app();
    const res = await put(hono, {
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

  it.each([
    { firstName: "Jane & Co", lastName: "Smith", phone: { country: "GB", number: "07400 123456" } },
    { firstName: "Jane", lastName: "", phone: { country: "GB", number: "07400 123456" } },
    { firstName: "Jane", lastName: "Smith", phone: { country: "GB", number: "123" } },
  ])("rejects values the platform would refuse: %j", async (body) => {
    const { hono, profileService } = app();
    expect((await put(hono, body)).status).toBe(400);
    expect(profileService.updateProfile).not.toHaveBeenCalled();
  });

  it("no longer offers a token route on Bid", async () => {
    const { hono } = app();
    const res = await hono.request("/users/me/auctions-sign-in", { method: "POST" });
    expect(res.status).toBe(404);
  });
});
