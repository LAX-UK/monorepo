import type { IBidCeilingReader } from "@auction/persistence/interfaces";
import type { TelephoneBidBooking } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { fakeBidAuthority } from "../testing/fake-bid-authority.js";
import { buildTelephoneBidBookingService } from "./telephone-bid-booking.service.js";

const CEILING = "10000.00";

const lotRow = (id: string) => ({
  id,
  saleId: "sale-1",
  deletedAt: null,
  auctionType: "english",
  startingPrice: "500.00",
  currentPrice: "500.00",
  minBidIncrement: "100.00",
  marketingDetails: {},
});

const booking = (over: Partial<TelephoneBidBooking> = {}): TelephoneBidBooking =>
  ({
    id: "booking-1",
    saleId: "sale-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    lotIds: ["lot-1"],
    authorizedMax: "5000.00",
    status: "confirmed",
    limitIncreaseRequestedAt: null,
    limitIncreaseAmount: null,
    ...over,
  }) as TelephoneBidBooking;

function setup(existing: TelephoneBidBooking = booking()) {
  const repo = {
    findById: vi.fn().mockResolvedValue(existing),
    findByIdForUser: vi.fn().mockResolvedValue(existing),
    findActiveForSaleUserEntity: vi.fn().mockResolvedValue(null),
    insert: vi.fn().mockResolvedValue(existing),
    update: vi.fn().mockResolvedValue(existing),
  };
  const lotRepo = {
    findByIds: vi.fn().mockResolvedValue([lotRow("lot-1")]),
    findBySaleId: vi.fn().mockResolvedValue([lotRow("lot-1"), lotRow("lot-2")]),
  };
  const ceilings: IBidCeilingReader = {
    forLot: vi.fn(),
    platformDefault: vi.fn(),
    forLots: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, CEILING]))),
  };
  const service = buildTelephoneBidBookingService({
    repo: repo as never,
    detailReader: { enrichForUser: vi.fn() } as never,
    saleRepo: {
      findById: vi
        .fn()
        .mockResolvedValue({ id: "sale-1", deliveryMode: "onsite", status: "scheduled" }),
    } as never,
    lotRepo: lotRepo as never,
    userPhoneReader: {
      findByUserId: vi
        .fn()
        .mockResolvedValue({ phoneNumber: "+447700900123", phoneNumberVerified: true }),
    },
    legalEntityRepository: {
      findById: vi.fn().mockResolvedValue({ id: "le-1", status: "approved" }),
    } as never,
    bidAuthority: fakeBidAuthority("owner"),
    ceilings,
  });
  return { service, repo, lotRepo, ceilings };
}

const create = (
  service: ReturnType<typeof setup>["service"],
  authorizedMax: number,
  lotIds?: string[],
) =>
  service.requestBooking({
    userId: "user-1",
    saleId: "sale-1",
    buyerLegalEntityId: "le-1",
    authorizedMax,
    ...(lotIds ? { lotIds } : {}),
  });

describe("telephone booking limits and the bid ceiling", () => {
  it("refuses a new booking above the ceiling, with the typed code and the doc copy", async () => {
    const { service, repo } = setup();
    const result = await create(service, 20_000, ["lot-1"]);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.status).toBe(400);
      expect(result.error.code).toBe("bid_above_ceiling");
      expect(result.error.details).toMatchObject({ ceiling: CEILING });
      expect(result.error.message).toContain("lax bid accepts bids up to £10,000");
    }
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("accepts a new booking at the ceiling, and one with no maximum", async () => {
    const { service, repo, ceilings } = setup();
    expect((await create(service, 10_000, ["lot-1"])).isOk()).toBe(true);
    const none = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
    });
    expect(none.isOk()).toBe(true);
    expect(repo.insert).toHaveBeenCalledTimes(2);
    expect(ceilings.forLots).toHaveBeenCalledTimes(1);
  });

  it("checks every lot of the sale when the booking names none", async () => {
    const { service, lotRepo, ceilings } = setup();
    const result = await create(service, 20_000);
    expect(result.isErr() && result.error.code).toBe("bid_above_ceiling");
    expect(lotRepo.findBySaleId).toHaveBeenCalledWith("sale-1");
    expect(ceilings.forLots).toHaveBeenCalledWith(["lot-1", "lot-2"], undefined);
  });

  it("refuses a limit increase request above the ceiling and stores nothing", async () => {
    const { service, repo } = setup();
    const result = await service.requestLimitIncrease({
      bookingId: "booking-1",
      userId: "user-1",
      amount: 10_001,
    });
    expect(result.isErr() && result.error.code).toBe("bid_above_ceiling");
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("accepts a limit increase request within the ceiling", async () => {
    const { service, repo } = setup();
    const result = await service.requestLimitIncrease({
      bookingId: "booking-1",
      userId: "user-1",
      amount: 9_000,
    });
    expect(result.isOk()).toBe(true);
    expect(repo.update).toHaveBeenCalledOnce();
  });

  it("refuses staff approval of a pending increase that is now above the ceiling", async () => {
    const { service, repo } = setup(
      booking({
        limitIncreaseRequestedAt: new Date(),
        limitIncreaseAmount: "50000.00",
      }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isErr() && result.error.code).toBe("bid_above_ceiling");
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("approves a pending increase within the ceiling", async () => {
    const { service, repo } = setup(
      booking({ limitIncreaseRequestedAt: new Date(), limitIncreaseAmount: "8000.00" }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isOk()).toBe(true);
    expect(repo.update).toHaveBeenCalledOnce();
  });

  it("accepts staff approval of an amount exactly equal to the ceiling", async () => {
    const { service, repo } = setup(
      booking({ limitIncreaseRequestedAt: new Date(), limitIncreaseAmount: CEILING }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isOk()).toBe(true);
    expect(repo.update).toHaveBeenCalledOnce();
  });

  it("gives staff the clerk copy, not the bidder copy, when approval is refused", async () => {
    const { service } = setup(
      booking({ limitIncreaseRequestedAt: new Date(), limitIncreaseAmount: "50000.00" }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isErr() && result.error.message).toBe(
      "£50,000 is over this lot's bid ceiling of £10,000. A sales manager can raise it in the lot's bidding settings.",
    );
  });

  it("gives staff the several-lots copy when the booking names several lots", async () => {
    const { service } = setup(
      booking({
        lotIds: ["lot-1", "lot-2"],
        limitIncreaseRequestedAt: new Date(),
        limitIncreaseAmount: "50000.00",
      }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isErr() && result.error.message).toBe(
      "£50,000 is over the highest bid ceiling of these lots, £10,000. A sales manager can raise it in the lots' bidding settings.",
    );
  });

  it("gives staff the whole-sale copy when the booking names no lots", async () => {
    const { service } = setup(
      booking({
        lotIds: [],
        limitIncreaseRequestedAt: new Date(),
        limitIncreaseAmount: "50000.00",
      }),
    );
    const result = await service.approveLimitIncrease({
      bookingId: "booking-1",
      staffUserId: "staff-1",
    });
    expect(result.isErr() && result.error.message).toBe(
      "£50,000 is over the highest bid ceiling in this sale, £10,000. A sales manager can raise it in the sale's or a lot's bidding settings.",
    );
  });

  it("names the scope in the copy: this lot, these lots, or this sale", async () => {
    const one = setup();
    const r1 = await create(one.service, 20_000, ["lot-1"]);
    expect(r1.isErr() && r1.error.message).toContain("up to £10,000 on this lot.");
    expect(r1.isErr() && r1.error.message).toContain("The highest you can set is £10,000.");

    const many = setup();
    many.lotRepo.findByIds.mockResolvedValue([lotRow("lot-1"), lotRow("lot-2")]);
    const r2 = await create(many.service, 20_000, ["lot-1", "lot-2"]);
    expect(r2.isErr() && r2.error.message).toContain("up to £10,000 on these lots.");

    const sale = setup();
    const r3 = await create(sale.service, 20_000);
    expect(r3.isErr() && r3.error.message).toContain("up to £10,000 in this sale.");
  });

  it("refuses adding lots to a whole-sale booking when its maximum is above their ceiling", async () => {
    const { service, repo, ceilings } = setup(booking({ lotIds: [], authorizedMax: "20000.00" }));
    const result = await service.addLotsOfInterest({
      bookingId: "booking-1",
      userId: "user-1",
      lotIds: ["lot-1"],
    });
    expect(result.isErr() && result.error.code).toBe("bid_above_ceiling");
    expect(ceilings.forLots).toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("allows adding lots to a whole-sale booking when its maximum is within their ceiling", async () => {
    const { service, repo } = setup(booking({ lotIds: [], authorizedMax: "5000.00" }));
    const result = await service.addLotsOfInterest({
      bookingId: "booking-1",
      userId: "user-1",
      lotIds: ["lot-1"],
    });
    expect(result.isOk()).toBe(true);
    expect(repo.update).toHaveBeenCalledOnce();
  });
});
