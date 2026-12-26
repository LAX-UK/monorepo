import type { StaffRoles } from "@auction/types";
import { STALE_EDIT_CODE } from "@auction/validators";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import { LotError } from "../lib/errors.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createLotRoutes } from "./lots.js";
import { createSaleRoutes } from "./sales.js";

const lotId = "11111111-1111-4111-8111-111111111111";
const saleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LOADED = "2026-12-01T10:00:00.000Z";
const CHANGED = "2026-12-01T10:05:00.000Z";

function mount() {
  const base = stubCatalogRouteServices();
  const lotUpdate = vi.fn();
  const saleUpdate = vi.fn();
  const lotMarketing = vi.fn();
  const container = {
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    admin: {
      stepUp: { requireStaffStepUp: async (_c: unknown, next: () => Promise<void>) => next() },
    },
    lotService: {},
    saleService: {},
    saleFollowService: {},
    saleBiddersService: { list: vi.fn() },
    saleSoftDeleteService: { softDelete: vi.fn(), getDeleteEligibility: vi.fn() },
    saleStatusTransitionService: { setLotStatus: vi.fn() },
    mediaUrlResolver: { resolveMany: vi.fn().mockResolvedValue([]) },
    catalogRoutes: stubCatalogRouteServices({
      lotLifecycleHttp: {
        ...base.lotLifecycleHttp,
        update: lotUpdate,
        updateMarketingDetails: lotMarketing,
      },
      saleLifecycleHttp: { ...base.saleLifecycleHttp, updateDraft: saleUpdate },
    }),
    bidding: {
      lotBidHistoryHttp: {},
      placeBidHttp: {},
      autoBidHttp: {},
      absenteeBidHttp: {},
      saleRegistrationHttp: {},
      conditionReportHttp: {},
    },
    env: {},
    redis: {},
    kycService: { isConfigured: () => false },
    requireSubmissionsLegalEntityContext: vi.fn(),
    db: {},
    objectStorage: {},
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "staff-1",
      role: "staff",
      staffRoles: ["administrator"] as StaffRoles,
      identitySessionId: "session-1",
      scopes: ["bid.read", "bid.write"],
    }),
  };
  const app = new Hono();
  app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));
  app.route("/sales", createSaleRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app, lotUpdate, saleUpdate, lotMarketing };
}

const patch = (app: Hono, url: string, body: unknown) =>
  app.request(`http://t${url}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const stale = (noun: string) =>
  ({
    kind: "err",
    error: new LotError(`This ${noun} was updated by someone else.`, 409, STALE_EDIT_CODE, {
      currentUpdatedAt: CHANGED,
    }),
  }) as const;

describe("PATCH /lots/:id with a version token", () => {
  it("passes the token on, apart from the lot's own fields, when it is sent", async () => {
    const { app, lotUpdate } = mount();
    lotUpdate.mockResolvedValue({ kind: "ok", data: { id: lotId, images: [] } });

    const res = await patch(app, `/lots/${lotId}`, { title: "After", expectedUpdatedAt: LOADED });

    expect(res.status).toBe(200);
    const call = lotUpdate.mock.calls[0]?.[0];
    expect(call.body).toEqual({ title: "After" });
    expect(call.expectedUpdatedAt).toEqual(new Date(LOADED));
  });

  it("answers 409 with the typed code and when the lot changed on a mismatch", async () => {
    const { app, lotUpdate } = mount();
    lotUpdate.mockResolvedValue(stale("lot"));

    const res = await patch(app, `/lots/${lotId}`, { title: "After", expectedUpdatedAt: LOADED });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "This lot was updated by someone else.",
      code: STALE_EDIT_CODE,
      meta: { currentUpdatedAt: CHANGED },
    });
  });

  it("takes no token for granted when none is sent", async () => {
    const { app, lotUpdate } = mount();
    lotUpdate.mockResolvedValue({ kind: "ok", data: { id: lotId, images: [] } });

    const res = await patch(app, `/lots/${lotId}`, { title: "After" });

    expect(res.status).toBe(200);
    expect(lotUpdate.mock.calls[0]?.[0]).not.toHaveProperty("expectedUpdatedAt");
  });

  it("refuses a token that is not an instant", async () => {
    const { app, lotUpdate } = mount();

    const res = await patch(app, `/lots/${lotId}`, { title: "After", expectedUpdatedAt: "later" });

    expect(res.status).toBe(400);
    expect(lotUpdate).not.toHaveBeenCalled();
  });
});

describe("PATCH /sales/:id with a version token", () => {
  it("hands the token to the sale edit when it is sent", async () => {
    const { app, saleUpdate } = mount();
    saleUpdate.mockResolvedValue({ kind: "ok", data: { id: saleId } });

    const res = await patch(app, `/sales/${saleId}`, {
      title: "Morning",
      expectedUpdatedAt: LOADED,
    });

    expect(res.status).toBe(200);
    expect(saleUpdate.mock.calls[0]?.[0].patch).toEqual({
      title: "Morning",
      expectedUpdatedAt: LOADED,
    });
  });

  it("answers 409 with the typed code and when the sale changed on a mismatch", async () => {
    const { app, saleUpdate } = mount();
    saleUpdate.mockResolvedValue(stale("sale"));

    const res = await patch(app, `/sales/${saleId}`, {
      title: "Morning",
      expectedUpdatedAt: LOADED,
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: STALE_EDIT_CODE,
      meta: { currentUpdatedAt: CHANGED },
    });
  });

  it("carries no token when none is sent", async () => {
    const { app, saleUpdate } = mount();
    saleUpdate.mockResolvedValue({ kind: "ok", data: { id: saleId } });

    const res = await patch(app, `/sales/${saleId}`, { title: "Morning" });

    expect(res.status).toBe(200);
    expect(saleUpdate.mock.calls[0]?.[0].patch).toEqual({ title: "Morning" });
  });
});

describe("PUT /lots/:id/marketing-details with a version token", () => {
  const put = (app: Hono, body: unknown) =>
    app.request(`http://t/lots/${lotId}/marketing-details`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("passes the token on, apart from the copy's own fields, when it is sent", async () => {
    const { app, lotMarketing } = mount();
    lotMarketing.mockResolvedValue({ kind: "ok", data: { id: lotId, images: [] } });

    const res = await put(app, { artistNote: "A note", expectedUpdatedAt: LOADED });

    expect(res.status).toBe(200);
    const call = lotMarketing.mock.calls[0]?.[0];
    expect(call.body).toEqual({ artistNote: "A note" });
    expect(call.expectedUpdatedAt).toEqual(new Date(LOADED));
  });

  it("answers 409 with the typed code and when the lot changed on a mismatch", async () => {
    const { app, lotMarketing } = mount();
    lotMarketing.mockResolvedValue(stale("lot"));

    const res = await put(app, { artistNote: "A note", expectedUpdatedAt: LOADED });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "This lot was updated by someone else.",
      code: STALE_EDIT_CODE,
      meta: { currentUpdatedAt: CHANGED },
    });
  });

  it("takes no token for granted when none is sent", async () => {
    const { app, lotMarketing } = mount();
    lotMarketing.mockResolvedValue({ kind: "ok", data: { id: lotId, images: [] } });

    await put(app, { artistNote: "A note" });

    expect(lotMarketing.mock.calls[0]?.[0]).not.toHaveProperty("expectedUpdatedAt");
  });
});
