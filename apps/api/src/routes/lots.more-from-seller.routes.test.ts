import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubBiddingRouteServices } from "../testing/stub-bidding-route-services.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createLotRoutes } from "./lots.js";

const LOT = "11111111-1111-4111-8111-111111111111";

function mount(response = { status: 200, body: { data: [{ id: "other" }] } }) {
  const listMoreFromSeller = vi.fn().mockResolvedValue(response);
  const getSessionUser = vi.fn().mockResolvedValue(null);
  const catalogRoutes = stubCatalogRouteServices();
  catalogRoutes.lotReadHttp.listMoreFromSeller = listMoreFromSeller;
  const container = {
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    catalogRoutes,
    redis: null,
    env: {},
    kycService: null,
    bidding: stubBiddingRouteServices(),
    requireSubmissionsLegalEntityContext: vi.fn(),
  } as unknown as Container;
  const authenticator = { getSessionUser } as unknown as IAuthenticator;
  const app = new Hono();
  app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app, listMoreFromSeller, getSessionUser };
}

describe("GET /lots/:id/more-from-seller", () => {
  it("answers with the lots, asking by lot id alone", async () => {
    const { app, listMoreFromSeller } = mount();
    const res = await app.request(`http://t/lots/${LOT}/more-from-seller`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [{ id: "other" }] });
    expect(listMoreFromSeller).toHaveBeenCalledWith({ lotId: LOT });
  });

  it("never reads the session, so its answer cannot differ by viewer and is safe to share", async () => {
    const { app, getSessionUser } = mount();
    await app.request(`http://t/lots/${LOT}/more-from-seller`, {
      headers: { cookie: "session=signed-in", authorization: "Bearer x" },
    });
    expect(getSessionUser).not.toHaveBeenCalled();
  });

  it("passes a 404 through, and refuses an id that is not a lot id", async () => {
    const missing = mount({ status: 404, body: { error: "Not found" } } as never);
    expect((await missing.app.request(`http://t/lots/${LOT}/more-from-seller`)).status).toBe(404);
    const { app, listMoreFromSeller } = mount();
    expect((await app.request("http://t/lots/not-an-id/more-from-seller")).status).toBe(400);
    expect(listMoreFromSeller).not.toHaveBeenCalled();
  });
});
