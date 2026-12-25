import type { IBidCeilingReader } from "@auction/persistence/interfaces";
import type { TelephoneBidBooking } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { AdminTelephoneBookingApplicationService } from "../../services/admin/admin-telephone-booking-application.service.js";
import { buildTelephoneBidBookingService } from "../../services/telephone-bid-booking.service.js";
import { fakeBidAuthority } from "../../testing/fake-bid-authority.js";
import { createAdminTelephoneBookingRoutes } from "./admin.routes.js";

const SALE_ID = "550e8400-e29b-41d4-a716-446655440000";
const BOOKING_ID = "660e8400-e29b-41d4-a716-446655440000";
const CEILING = "10000.00";

const lotRow = {
  id: "lot-1",
  saleId: SALE_ID,
  deletedAt: null,
  auctionType: "english",
  startingPrice: "500.00",
  currentPrice: "500.00",
  minBidIncrement: "100.00",
  marketingDetails: {},
};

// The real staff service and the real application service sit behind the route, so the
// service error to HTTP mapping is exercised, not mocked.
function mount(limitIncreaseAmount: string) {
  const booking = {
    id: BOOKING_ID,
    saleId: SALE_ID,
    userId: "user-1",
    lotIds: ["lot-1"],
    authorizedMax: "5000.00",
    status: "confirmed",
    limitIncreaseRequestedAt: new Date(),
    limitIncreaseAmount,
  } as TelephoneBidBooking;
  const repo = {
    findById: vi.fn().mockResolvedValue(booking),
    update: vi.fn().mockResolvedValue(booking),
  };
  const ceilings: IBidCeilingReader = {
    forLot: vi.fn(),
    platformDefault: vi.fn(),
    forLots: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, CEILING]))),
  };
  const service = buildTelephoneBidBookingService({
    repo: repo as never,
    detailReader: { enrichForUser: vi.fn() } as never,
    saleRepo: { findById: vi.fn() } as never,
    lotRepo: { findByIds: vi.fn().mockResolvedValue([lotRow]), findBySaleId: vi.fn() } as never,
    userPhoneReader: { findByUserId: vi.fn() },
    legalEntityRepository: { findById: vi.fn() } as never,
    bidAuthority: fakeBidAuthority("owner"),
    ceilings,
  });
  const application = new AdminTelephoneBookingApplicationService(service, service, {
    canTakeTelephoneLines: vi.fn().mockResolvedValue(true),
  } as never);
  const app = new Hono<{ Variables: { userId?: string } }>();
  app.use("*", async (c, next) => {
    c.set("userId", "staff-1");
    await next();
  });
  app.route(
    "/",
    createAdminTelephoneBookingRoutes({ admin: { telephoneBookings: application } } as never),
  );
  return { app, repo };
}

const approve = (app: Hono<{ Variables: { userId?: string } }>) =>
  app.request(`/sales/${SALE_ID}/telephone-bookings/${BOOKING_ID}/approve-limit-increase`, {
    method: "POST",
  });

describe("POST /sales/:saleId/telephone-bookings/:bookingId/approve-limit-increase: bid ceiling", () => {
  it("answers 400 bid_above_ceiling with the staff copy, and leaves the request pending", async () => {
    const { app, repo } = mount("50000.00");
    const res = await approve(app);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "bid_above_ceiling",
      error:
        "£50,000 is over this lot's bid ceiling of £10,000. A sales manager can raise it in the lot's bidding settings.",
      details: { ceiling: CEILING },
    });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("approves an amount exactly equal to the ceiling", async () => {
    const { app, repo } = mount(CEILING);
    const res = await approve(app);
    expect(res.status).toBe(200);
    expect(repo.update).toHaveBeenCalledOnce();
  });
});
