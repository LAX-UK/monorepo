import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createBuyerTelephoneBookingRoutes } from "./buyer.routes.js";

const SALE_ID = "550e8400-e29b-41d4-a716-446655440000";
const BOOKING_ID = "660e8400-e29b-41d4-a716-446655440000";
const ENTITY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const refusal = {
  kind: "err" as const,
  error: {
    message: "This amount is too high to bid online.",
    status: 400,
    code: "bid_above_ceiling",
    details: { ceiling: "10000.00", maxAllowed: "10000.00" },
  },
};

function mount() {
  const telephoneBookingHttp = {
    requestBooking: vi.fn().mockResolvedValue(refusal),
    requestLimitIncrease: vi.fn().mockResolvedValue(refusal),
  };
  const container = {
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    kycService: null,
    bidding: { telephoneBookingHttp },
  };
  const authenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "user-1",
      role: "client",
      scopes: ["bid.read", "bid.write"],
    }),
  };
  const app = new Hono();
  app.route("/", createBuyerTelephoneBookingRoutes(container as never, authenticator as never));
  return { app, telephoneBookingHttp };
}

const post = (app: Hono, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer t" },
    body: JSON.stringify(body),
  });

describe("telephone booking routes: bid ceiling refusal", () => {
  it("answers a booking above the ceiling with 400, the typed code and its details", async () => {
    const { app, telephoneBookingHttp } = mount();
    const res = await post(app, `/sales/${SALE_ID}/telephone-bookings`, {
      buyerLegalEntityId: ENTITY_ID,
      authorizedMax: 20_000,
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "bid_above_ceiling",
      details: { ceiling: "10000.00", maxAllowed: "10000.00" },
    });
    expect(telephoneBookingHttp.requestBooking).toHaveBeenCalledWith(
      expect.objectContaining({ authorizedMax: 20_000 }),
    );
  });

  it("answers a limit increase above the ceiling with 400 and the typed code", async () => {
    const { app } = mount();
    const res = await post(app, `/telephone-bookings/${BOOKING_ID}/limit-increase`, {
      amount: 20_000,
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "bid_above_ceiling" });
  });
});
