import { normalizeStaffRoles } from "@auction/types";
import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubStepUpGuard } from "../testing/staff-mutation-guards.js";
import { stubBiddingRouteServices } from "../testing/stub-bidding-route-services.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createLotRoutes } from "./lots.js";
import { createSaleRoutes } from "./sales.js";

const lotId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherLotId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const saleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type Spy = ReturnType<typeof vi.fn>;

type Harness = {
  app: Hono;
  lotLifecycle: { cancel: Spy; bulkLots: Spy };
  saleLifecycle: { bulkSoftDelete: Spy };
  saleLots: { cancelLotOnSale: Spy; setLotStatus: Spy };
};

function harness(recentSignIn: boolean): Harness {
  const lotLifecycle = { cancel: vi.fn(), bulkLots: vi.fn() };
  const saleLifecycle = { bulkSoftDelete: vi.fn() };
  const saleLots = { cancelLotOnSale: vi.fn(), setLotStatus: vi.fn() };
  const base = stubCatalogRouteServices();
  const container = {
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    admin: { stepUp: stubStepUpGuard(recentSignIn) },
    lotService: { getById: vi.fn(), cancel: vi.fn(), bulkPublishOrCancel: vi.fn() },
    lotSoftDeleteService: { getDeleteEligibility: vi.fn() },
    saleService: {},
    saleSoftDeleteService: { getDeleteEligibility: vi.fn() },
    saleStatusTransitionService: { setLotStatus: vi.fn() },
    saleFollowService: {},
    saleBiddersService: { list: vi.fn() },
    mediaUrlResolver: {},
    kycService: { isConfigured: () => false },
    requireSubmissionsLegalEntityContext: vi.fn(),
    redis: {},
    lotLifecycleQueryService: { getSnapshotsForLots: vi.fn() },
    catalogRoutes: stubCatalogRouteServices({
      lotLifecycleHttp: { ...base.lotLifecycleHttp, ...lotLifecycle },
      saleLifecycleHttp: { ...base.saleLifecycleHttp, ...saleLifecycle },
      saleLotMembershipHttp: { ...base.saleLotMembershipHttp, ...saleLots },
    }),
    bidding: stubBiddingRouteServices(),
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "staff-1",
      role: "staff",
      staffRoles: normalizeStaffRoles(["sales_manager"]),
      identitySessionId: "session-1",
      scopes: ["bid.write"],
    }),
  };
  const app = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));
  app.route("/sales", createSaleRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app: app as unknown as Hono, lotLifecycle, saleLifecycle, saleLots };
}

const post = (app: Hono, path: string, body: unknown) =>
  app.request(`http://t${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const REASON = "Seller asked to pull the work";
const cancelledLot = { kind: "ok", data: { id: lotId, status: "cancelled", images: [] } };

type Route = {
  name: string;
  path: string;
  body: Record<string, unknown>;
  withoutReason: Record<string, unknown>;
  spy: (h: Harness) => Spy;
  ok: unknown;
};

const withdrawRoutes: Route[] = [
  {
    name: "POST /lots/:id/cancel",
    path: `/lots/${lotId}/cancel`,
    body: { reason: REASON },
    withoutReason: {},
    spy: (h) => h.lotLifecycle.cancel,
    ok: cancelledLot,
  },
  {
    name: "POST /lots/bulk (withdraw)",
    path: "/lots/bulk",
    body: { ids: [lotId, otherLotId], op: "cancel", reason: REASON },
    withoutReason: { ids: [lotId, otherLotId], op: "cancel" },
    spy: (h) => h.lotLifecycle.bulkLots,
    ok: { kind: "ok", data: { attempted: 2, failed: 0, errors: [] } },
  },
  {
    name: "POST /sales/:id/lots/:lotId/cancel",
    path: `/sales/${saleId}/lots/${lotId}/cancel`,
    body: { reason: REASON },
    withoutReason: {},
    spy: (h) => h.saleLots.cancelLotOnSale,
    ok: cancelledLot,
  },
  {
    name: "POST /sales/:id/lots/:lotId/status (cancelled)",
    path: `/sales/${saleId}/lots/${lotId}/status`,
    body: { status: "cancelled", reason: REASON },
    withoutReason: { status: "cancelled" },
    spy: (h) => h.saleLots.setLotStatus,
    ok: cancelledLot,
  },
];

describe("withdrawing a lot needs a recent sign-in and a reason on every route", () => {
  for (const route of withdrawRoutes) {
    describe(route.name, () => {
      it("is refused with step_up_required when the sign-in is old, and does nothing", async () => {
        const h = harness(false);
        const res = await post(h.app, route.path, route.body);
        expect(res.status).toBe(403);
        expect(((await res.json()) as { code: string }).code).toBe("step_up_required");
        expect(route.spy(h)).not.toHaveBeenCalled();
      });

      it("is refused without a reason, and does nothing", async () => {
        const h = harness(true);
        const res = await post(h.app, route.path, route.withoutReason);
        expect(res.status).toBe(400);
        expect(route.spy(h)).not.toHaveBeenCalled();
      });

      it("is refused with a blank reason", async () => {
        const h = harness(true);
        const res = await post(h.app, route.path, { ...route.body, reason: "   " });
        expect(res.status).toBe(400);
        expect(route.spy(h)).not.toHaveBeenCalled();
      });

      it("withdraws with a recent sign-in and a reason", async () => {
        const h = harness(true);
        route.spy(h).mockResolvedValue(route.ok);
        const res = await post(h.app, route.path, route.body);
        expect(res.status).toBe(200);
        expect(route.spy(h)).toHaveBeenCalledTimes(1);
      });
    });
  }

  it("keeps publishing lots in bulk free of the sign-in prompt", async () => {
    const h = harness(false);
    h.lotLifecycle.bulkLots.mockResolvedValue({
      kind: "ok",
      data: { attempted: 1, failed: 0, errors: [] },
    });
    const res = await post(h.app, "/lots/bulk", { ids: [lotId], op: "publish" });
    expect(res.status).toBe(200);
  });

  it("keeps other lot status moves free of the sign-in prompt", async () => {
    const h = harness(false);
    h.saleLots.setLotStatus.mockResolvedValue(cancelledLot);
    const res = await post(h.app, `/sales/${saleId}/lots/${lotId}/status`, {
      status: "scheduled",
    });
    expect(res.status).toBe(200);
  });
});

describe("withdrawal bodies are read strictly", () => {
  it("refuses a bulk withdrawal sent as text/plain, and does nothing", async () => {
    const h = harness(true);
    const res = await h.app.request("http://t/lots/bulk", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ ids: [lotId], op: "cancel", reason: REASON }),
    });
    expect(res.status).toBe(400);
    expect(h.lotLifecycle.bulkLots).not.toHaveBeenCalled();
  });

  it("still asks for the sign-in when the same body is sent as text/plain", async () => {
    const h = harness(false);
    const res = await h.app.request("http://t/lots/bulk", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ ids: [lotId], op: "cancel", reason: REASON }),
    });
    expect(res.status).toBe(403);
    expect(h.lotLifecycle.bulkLots).not.toHaveBeenCalled();
  });

  it("refuses a status of Cancelled in another case, and does nothing", async () => {
    const h = harness(false);
    const res = await post(h.app, `/sales/${saleId}/lots/${lotId}/status`, {
      status: "Cancelled",
      reason: REASON,
    });
    expect(res.status).toBe(400);
    expect(h.saleLots.setLotStatus).not.toHaveBeenCalled();
  });

  it("passes the trimmed reason on to the withdrawal", async () => {
    const h = harness(true);
    h.saleLots.setLotStatus.mockResolvedValue(cancelledLot);
    await post(h.app, `/sales/${saleId}/lots/${lotId}/status`, {
      status: "cancelled",
      reason: `  ${REASON}  `,
    });
    expect(h.saleLots.setLotStatus).toHaveBeenCalledWith(
      expect.objectContaining({ reason: REASON }),
    );
  });
});

describe("deleting lots or sales in bulk needs a recent sign-in", () => {
  it("refuses bulk lot delete when the sign-in is old", async () => {
    const h = harness(false);
    const res = await post(h.app, "/lots/bulk", {
      ids: [lotId],
      op: "soft_delete",
      confirmationPhrase: "DELETE 1 DRAFT LOTS",
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("step_up_required");
    expect(h.lotLifecycle.bulkLots).not.toHaveBeenCalled();
  });

  it("refuses bulk sale delete when the sign-in is old", async () => {
    const h = harness(false);
    const res = await post(h.app, "/sales/bulk", {
      ids: [saleId],
      op: "soft_delete",
      confirmationPhrase: "DELETE 1 DRAFT SALES",
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("step_up_required");
    expect(h.saleLifecycle.bulkSoftDelete).not.toHaveBeenCalled();
  });

  it("deletes sales in bulk with a recent sign-in", async () => {
    const h = harness(true);
    h.saleLifecycle.bulkSoftDelete.mockResolvedValue({
      kind: "ok",
      data: { attempted: 1, failed: 0, errors: [] },
    });
    const res = await post(h.app, "/sales/bulk", {
      ids: [saleId],
      op: "soft_delete",
      confirmationPhrase: "DELETE 1 DRAFT SALES",
    });
    expect(res.status).toBe(200);
    expect(h.saleLifecycle.bulkSoftDelete).toHaveBeenCalledTimes(1);
  });
});
