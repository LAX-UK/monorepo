import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { fakeBidAuthority } from "../../testing/fake-bid-authority.js";
import { PaddleService } from "../paddle.service.js";
import { AdminLiveBiddingApplicationService } from "./admin-live-bidding-application.service.js";
import { StaffBidLimitRefusalRecorder } from "./staff-bid-limit-refusal.recorder.js";

const SALE_ID = "00000000-0000-4000-8000-000000000002";
const LOT_ID = "00000000-0000-4000-8000-000000000001";

/**
 * The clerk's paddle bid through the real paddle rules: a registered bidder who has not been
 * checked in at the desk is refused, and is accepted once they are.
 */
function build(checkedInAt: Date | null) {
  const placeBidWithIdempotency = vi.fn().mockResolvedValue({
    type: "ok",
    body: { data: { id: "bid-1", amount: "500.00" } },
  });
  const paddles = new PaddleService(
    {
      findBySaleAndPaddle: vi.fn().mockResolvedValue({
        registrationId: "reg-1",
        userId: "user-1",
        buyerLegalEntityId: "le-1",
        paddleNumber: 152,
        checkedInAt,
        kycStatus: "approved",
      }),
    } as never,
    { findById: vi.fn().mockResolvedValue({ id: LOT_ID, saleId: SALE_ID }) } as never,
    null,
    fakeBidAuthority("owner"),
    { findById: vi.fn() } as never,
    { publish: vi.fn(), withTx: vi.fn() } as never,
  );
  const events = { publish: vi.fn(async () => undefined), withTx: vi.fn() };
  const service = new AdminLiveBiddingApplicationService({
    bidPlacer: { placeBidWithIdempotency },
    onBlockPolicy: { assertLotOnBlock: vi.fn().mockResolvedValue(ok(undefined)) },
    paddleClerk: paddles as never,
    telephoneBookings: { assertBookingAllowsTelephoneBid: vi.fn() },
    adminMetrics: { recordBidPlaced: vi.fn() },
    bidRepo: { countForLot: vi.fn().mockResolvedValue(1) } as never,
    redis: {} as never,
    findLotById: vi.fn(),
    clerkPaddleBidSummaryPublisher: { publishClerkPaddleBidSummary: vi.fn() },
    clerkPaddleBidTelemetry: { recordOutcome: vi.fn(), logPlaced: vi.fn() },
    limitRefusals: new StaffBidLimitRefusalRecorder(events as never),
  });
  return { service, placeBidWithIdempotency };
}

const bid = {
  saleId: SALE_ID,
  lotId: LOT_ID,
  paddleNumber: 152,
  amount: 500,
  clerkUserId: "clerk-1",
};

describe("a clerk paddle bid for a registered bidder", () => {
  it("is refused with paddle_not_checked_in until they are checked in, and no bid is placed", async () => {
    const { service, placeBidWithIdempotency } = build(null);

    const out = await service.placeClerkPaddleBid(bid);

    expect(out.httpStatus).toBe(409);
    expect(out.body).toEqual({
      error: "Paddle 152 isn't checked in to the room. Check them in at the desk first.",
      code: "paddle_not_checked_in",
    });
    expect(placeBidWithIdempotency).not.toHaveBeenCalled();
  });

  it("is placed once they have checked in", async () => {
    const { service, placeBidWithIdempotency } = build(new Date("2026-12-04T18:00:00Z"));

    const out = await service.placeClerkPaddleBid(bid);

    expect(out.httpStatus).toBe(201);
    expect(placeBidWithIdempotency).toHaveBeenCalledWith(
      expect.objectContaining({
        placedByUserId: "user-1",
        buyerLegalEntityId: "le-1",
        paddleNumber: 152,
        placedVia: "saleroom",
      }),
    );
  });
});
