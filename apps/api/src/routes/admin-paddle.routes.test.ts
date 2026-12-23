import { Hono } from "hono";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { createAdminRoutes } from "./admin.js";

const SALE_ID = "00000000-0000-4000-8000-000000000002";
const LOT_ID = "00000000-0000-4000-8000-000000000001";
const REG_ID = "00000000-0000-4000-8000-0000000000a1";

function buildPaddleApp() {
  const placeClerkPaddleBid = vi.fn().mockResolvedValue({
    httpStatus: 201,
    body: { data: { id: "bid-paddle-1", amount: "500.00" } },
  });
  const changePaddle = vi
    .fn()
    .mockResolvedValue(ok({ paddleNumber: 142, previousPaddleNumber: 120 }));
  const undoCheckIn = vi.fn().mockResolvedValue(ok(undefined));
  const listSaleRoster = vi.fn().mockResolvedValue([
    {
      paddleNumber: 142,
      userId: "buyer-user",
      displayName: "Jane",
      bidLimit: null,
      hasActiveSelfServiceSession: false,
    },
  ]);

  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      disputeCases: { countOpenCases: vi.fn().mockResolvedValue(0) },
      liveBidding: { placeClerkPaddleBid, changePaddle, undoCheckIn, listSaleRoster },
      onsiteEvents: { listAdminEvents: vi.fn().mockResolvedValue([]) },
    },
    redis: {
      multi: () => ({
        zadd: vi.fn().mockReturnThis(),
        zremrangebyscore: vi.fn().mockReturnThis(),
        expire: vi.fn().mockReturnThis(),
        zcard: vi.fn().mockReturnThis(),
        exec: vi.fn().mockResolvedValue([
          [null, 1],
          [null, 0],
          [null, 1],
          [null, 0],
        ]),
      }),
    },
  } as unknown as Container;

  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "clerk-1",
      role: "staff",
      staffRoles: ["administrator"],
      scopes: ["bid.read", "bid.write"],
    }),
  };

  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  return {
    app,
    placeClerkPaddleBid,
    changePaddle,
    undoCheckIn,
    listSaleRoster,
  };
}

describe("paddle admin routes", () => {
  it("POST /admin/saleroom/paddle-bids resolves paddle and places bid", async () => {
    const { app, placeClerkPaddleBid } = buildPaddleApp();
    const res = await app.request("http://test/admin/saleroom/paddle-bids", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        saleId: SALE_ID,
        lotId: LOT_ID,
        paddleNumber: 142,
        amount: 500,
      }),
    });

    expect(res.status).toBe(201);
    expect(placeClerkPaddleBid).toHaveBeenCalledWith(
      expect.objectContaining({
        saleId: SALE_ID,
        lotId: LOT_ID,
        paddleNumber: 142,
        amount: 500,
        clerkUserId: "clerk-1",
      }),
    );
  });

  it.each([
    ["too short", "short"],
    ["too long", "k".repeat(129)],
  ])(
    "POST /admin/saleroom/paddle-bids refuses an Idempotency-Key header that is %s",
    async (_, key) => {
      const { app, placeClerkPaddleBid } = buildPaddleApp();
      const res = await app.request("http://test/admin/saleroom/paddle-bids", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify({ saleId: SALE_ID, lotId: LOT_ID, paddleNumber: 142, amount: 500 }),
      });

      expect(res.status).toBe(400);
      expect(placeClerkPaddleBid).not.toHaveBeenCalled();
    },
  );

  it("POST /admin/saleroom/paddle-bids passes a valid Idempotency-Key header through", async () => {
    const { app, placeClerkPaddleBid } = buildPaddleApp();
    const res = await app.request("http://test/admin/saleroom/paddle-bids", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": "clerk-confirm-abc123" },
      body: JSON.stringify({ saleId: SALE_ID, lotId: LOT_ID, paddleNumber: 142, amount: 500 }),
    });

    expect(res.status).toBe(201);
    expect(placeClerkPaddleBid).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "clerk-confirm-abc123" }),
    );
  });

  it("POST /admin/sales/:saleId/registrations/:registrationId/paddle changes the paddle", async () => {
    const { app, changePaddle } = buildPaddleApp();
    const res = await app.request(
      `http://test/admin/sales/${SALE_ID}/registrations/${REG_ID}/paddle`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paddleNumber: 142 }),
      },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { paddleNumber: 142, previousPaddleNumber: 120 } });
    expect(changePaddle).toHaveBeenCalledWith(
      expect.objectContaining({
        saleId: SALE_ID,
        registrationId: REG_ID,
        clerkUserId: "clerk-1",
        paddleNumber: 142,
      }),
    );
  });

  it("DELETE /admin/sales/:saleId/registrations/:registrationId/check-in undoes the check-in", async () => {
    const { app, undoCheckIn } = buildPaddleApp();
    const res = await app.request(
      `http://test/admin/sales/${SALE_ID}/registrations/${REG_ID}/check-in`,
      { method: "DELETE" },
    );

    expect(res.status).toBe(200);
    expect(undoCheckIn).toHaveBeenCalledWith(
      expect.objectContaining({
        saleId: SALE_ID,
        registrationId: REG_ID,
        clerkUserId: "clerk-1",
      }),
    );
  });

  it("GET /admin/sales/:saleId/paddles lists roster", async () => {
    const { app, listSaleRoster } = buildPaddleApp();
    const res = await app.request(`http://test/admin/sales/${SALE_ID}/paddles`);

    expect(res.status).toBe(200);
    expect(listSaleRoster).toHaveBeenCalledWith(SALE_ID);
    const json = (await res.json()) as { data?: { items?: unknown[] } };
    expect(json.data?.items?.length).toBe(1);
  });
});
