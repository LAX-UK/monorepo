import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { BiddingAbsenteeBidHttpApplicationService } from "../services/bidding/bidding-absentee-bid-http-application.service.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubBiddingRouteServices } from "../testing/stub-bidding-route-services.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createLotRoutes } from "./lots.js";

const lotId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const MAXIMUM = {
  id: "max-1",
  lotId,
  userId: "bidder-1",
  buyerLegalEntityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  maxAmount: "9000.00",
  placedAt: new Date("2026-11-25T10:00:00.000Z"),
};

type Session = { role: string; staffRoles?: StaffRoles } | null;

function mount(session: Session) {
  const listScheduledForLot = vi.fn().mockResolvedValue([MAXIMUM]);
  const getByIds = vi
    .fn()
    .mockResolvedValue([{ id: "bidder-1", name: "Early Bidder", email: "early@example.com" }]);
  const container = {
    env: {},
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    catalogRoutes: stubCatalogRouteServices(),
    kycService: null,
    redis: null,
    bidding: stubBiddingRouteServices({
      absenteeBidHttp: new BiddingAbsenteeBidHttpApplicationService(
        { listScheduledForLot } as never,
        { getByIds },
      ),
    }),
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi
      .fn()
      .mockResolvedValue(
        session ? { id: "user-1", scopes: ["bid.read"], staffRoles: undefined, ...session } : null,
      ),
  };
  const app = new Hono();
  app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app, listScheduledForLot, getByIds };
}

const auth = { authorization: "Bearer test-lax-bid-api-token" };
const url = `http://t/lots/${lotId}/scheduled-maximums`;

describe("GET /lots/:id/scheduled-maximums", () => {
  it("requires sign-in", async () => {
    const { app, listScheduledForLot } = mount(null);
    const res = await app.request(url);
    expect(res.status).toBe(401);
    expect(listScheduledForLot).not.toHaveBeenCalled();
  });

  it("never shows a bidder another bidder's maximum", async () => {
    const { app, listScheduledForLot } = mount({ role: "client" });
    const res = await app.request(url, { headers: auth });
    expect(res.status).toBe(403);
    expect(listScheduledForLot).not.toHaveBeenCalled();
  });

  it("refuses staff who do not manage auctions", async () => {
    for (const staffRoles of [["read_only"], ["cataloguer"]] as StaffRoles[]) {
      const { app, listScheduledForLot, getByIds } = mount({ role: "staff", staffRoles });
      const res = await app.request(url, { headers: auth });
      expect(res.status).toBe(403);
      expect(listScheduledForLot).not.toHaveBeenCalled();
      expect(getByIds).not.toHaveBeenCalled();
    }
  });

  it("lists the waiting maximums, with each bidder's name, for staff who manage auctions", async () => {
    const { app, listScheduledForLot, getByIds } = mount({
      role: "staff",
      staffRoles: ["sales_manager"],
    });
    const res = await app.request(url, { headers: auth });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = (await res.json()) as {
      data: { id: string; maxAmount: string; bidderName: string | null }[];
    };
    expect(body.data).toMatchObject([
      { id: "max-1", maxAmount: "9000.00", bidderName: "Early Bidder" },
    ]);
    expect(listScheduledForLot).toHaveBeenCalledWith(lotId);
    expect(getByIds).toHaveBeenCalledWith(["bidder-1"]);
  });

  it("rejects a lot id that is not a uuid", async () => {
    const { app } = mount({ role: "staff", staffRoles: ["sales_manager"] });
    const res = await app.request("http://t/lots/not-a-lot/scheduled-maximums", { headers: auth });
    expect(res.status).toBe(400);
  });
});
