import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { BiddingSaleRegistrationHttpApplicationService } from "../services/bidding/bidding-sale-registration-http-application.service.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import type { ISaleRegistrationBuyerService } from "../services/interfaces/sale-registration-service.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubBiddingRouteServices } from "../testing/stub-bidding-route-services.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createSaleRoutes } from "./sales.js";

const saleId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ENTITY = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const auth = { authorization: "Bearer test-lax-bid-api-token" };

function mount(opts: { signedIn: boolean; paddle?: number | null }) {
  const findMyPaddle = vi.fn().mockResolvedValue(opts.paddle ?? null);
  const buyer = { findMyPaddle } as unknown as ISaleRegistrationBuyerService;
  const container = {
    env: {},
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    catalogRoutes: stubCatalogRouteServices(),
    kycService: null,
    redis: null,
    saleService: {},
    saleFollowService: {},
    saleBiddersService: { list: vi.fn() },
    mediaUrlResolver: {},
    requireSubmissionsLegalEntityContext: createMiddleware(async (c, next) => {
      c.set("legalEntityContext", {
        legalEntityId: ENTITY,
        userId: c.get("userId") as string,
        role: "owner",
        isPrimaryAdmin: true,
      });
      await next();
    }),
    bidding: stubBiddingRouteServices({
      saleRegistrationHttp: new BiddingSaleRegistrationHttpApplicationService(buyer),
    }),
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi
      .fn()
      .mockResolvedValue(
        opts.signedIn
          ? { id: "user-1", role: "client", staffRoles: undefined, scopes: ["bid.read"] }
          : null,
      ),
  };
  const app = new Hono();
  app.route("/sales", createSaleRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app, findMyPaddle };
}

describe("GET /sales/:id/my-paddle", () => {
  it("requires sign-in and reads nothing for a signed-out caller", async () => {
    const { app, findMyPaddle } = mount({ signedIn: false });
    const res = await app.request(`http://t/sales/${saleId}/my-paddle`);
    expect(res.status).toBe(401);
    expect(findMyPaddle).not.toHaveBeenCalled();
  });

  it("answers with the paddle of the caller's own registration as the account they act as", async () => {
    const { app, findMyPaddle } = mount({ signedIn: true, paddle: 147 });
    const res = await app.request(`http://t/sales/${saleId}/my-paddle`, { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { paddleNumber: 147 } });
    expect(findMyPaddle).toHaveBeenCalledWith({
      userId: "user-1",
      saleId,
      buyerLegalEntityId: ENTITY,
    });
  });

  it("takes the account from the acting context, never from the request", async () => {
    const { app, findMyPaddle } = mount({ signedIn: true, paddle: 147 });
    await app.request(
      `http://t/sales/${saleId}/my-paddle?buyerLegalEntityId=dddddddd-dddd-4ddd-8ddd-dddddddddddd`,
      { headers: auth },
    );
    expect(findMyPaddle).toHaveBeenCalledWith(
      expect.objectContaining({ buyerLegalEntityId: ENTITY }),
    );
  });

  it("answers null until the account holds a paddle, and is never cached", async () => {
    const { app } = mount({ signedIn: true, paddle: null });
    const res = await app.request(`http://t/sales/${saleId}/my-paddle`, { headers: auth });
    expect(await res.json()).toEqual({ data: { paddleNumber: null } });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rejects a sale id that is not a uuid", async () => {
    const { app } = mount({ signedIn: true });
    const res = await app.request("http://t/sales/not-a-sale/my-paddle", { headers: auth });
    expect(res.status).toBe(400);
  });
});
