import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { describe, expect, it, vi } from "vitest";
import type { LotHono, LotRouteDeps } from "./_shared.js";
import { attachLotBiddingRoutes } from "./bidding.routes.js";

const LOT_ID = "550e8400-e29b-41d4-a716-446655440000";
const ENTITY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const pass = createMiddleware(async (_c, next) => next());

function mount() {
  const setAutoBid = vi
    .fn()
    .mockResolvedValue({ kind: "ok", data: { isActive: true }, status: 200 });
  const scheduleAbsentee = vi
    .fn()
    .mockResolvedValue({ kind: "ok", data: { id: "ab-1" }, status: 201 });
  const deps = {
    container: {
      bidding: {
        autoBidHttp: { setAutoBid },
        absenteeBidHttp: { scheduleAbsentee },
        conditionReportHttp: {},
        lotViewerHttp: {},
      },
    },
    requireAuth: createMiddleware(async (c, next) => {
      c.set("userId", "user-1");
      c.set("userRole", "client");
      await next();
    }),
    bidKycGate: pass,
    biddingKillSwitch: pass,
    bidUserRateLimit: pass,
    requireLegalEntity: createMiddleware(async (c, next) => {
      c.set("legalEntityContext", {
        legalEntityId: ENTITY_ID,
        userId: "user-1",
        role: "owner",
        isPrimaryAdmin: true,
      });
      await next();
    }),
    requireAccountOnboarding: pass,
    requireStaffStepUp: pass,
  } as unknown as LotRouteDeps;
  const app: LotHono = new Hono();
  attachLotBiddingRoutes(app, deps);
  const send = (path: string, method: string, body: unknown) =>
    app.request(`/${LOT_ID}/${path}`, {
      method,
      headers: { "Content-Type": "application/json", "Idempotency-Key": "clerk-confirm-abc123" },
      body: JSON.stringify(body),
    });
  return { send, setAutoBid, scheduleAbsentee };
}

describe("the maximum routes and the confirmation token", () => {
  it("PUT auto-bid passes the token to the auto-bid service", async () => {
    const { send, setAutoBid } = mount();
    const res = await send("auto-bid", "PUT", {
      maxAutoBidAmount: 56_000,
      autoBidStepAmount: 100,
      largeBidConfirmation: "tok",
    });
    expect(res.status).toBe(200);
    expect(setAutoBid).toHaveBeenCalledWith(
      expect.objectContaining({
        lotId: LOT_ID,
        maxAutoBidAmount: 56_000,
        largeBidConfirmation: "tok",
      }),
    );
  });

  it("PUT auto-bid sends no token when there is none", async () => {
    const { send, setAutoBid } = mount();
    await send("auto-bid", "PUT", { maxAutoBidAmount: 5000, autoBidStepAmount: 100 });
    expect(setAutoBid.mock.calls[0]?.[0]).not.toHaveProperty("largeBidConfirmation");
  });

  it("PUT auto-bid refuses a maximum over the technical maximum, and a step with sub-penny digits", async () => {
    const { send, setAutoBid } = mount();
    expect(
      (await send("auto-bid", "PUT", { maxAutoBidAmount: 2_000_000_000, autoBidStepAmount: 100 }))
        .status,
    ).toBe(400);
    expect(
      (await send("auto-bid", "PUT", { maxAutoBidAmount: 5000, autoBidStepAmount: 10.005 })).status,
    ).toBe(400);
    expect(setAutoBid).not.toHaveBeenCalled();
  });

  it("POST absentee-bids passes the token to the absentee service", async () => {
    const { send, scheduleAbsentee } = mount();
    const res = await send("absentee-bids", "POST", {
      buyerLegalEntityId: ENTITY_ID,
      maxAmount: 56_000,
      largeBidConfirmation: "tok",
    });
    expect(res.status).toBe(201);
    expect(scheduleAbsentee).toHaveBeenCalledWith(
      expect.objectContaining({ maxAmount: 56_000, largeBidConfirmation: "tok" }),
    );
  });

  it("POST absentee-bids refuses a maximum over the technical maximum", async () => {
    const { send, scheduleAbsentee } = mount();
    const res = await send("absentee-bids", "POST", {
      buyerLegalEntityId: ENTITY_ID,
      maxAmount: 1_000_000_000_000,
    });
    expect(res.status).toBe(400);
    expect(scheduleAbsentee).not.toHaveBeenCalled();
  });
});
