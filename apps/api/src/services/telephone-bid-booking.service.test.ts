import {
  BidError,
  type IBidAuthority,
  type IBidIdentityEligibilityGate,
} from "@auction/bidding-runtime";
import type { ITelephoneBookingUserPhoneReader } from "@auction/persistence/interfaces";
import type { ITelephoneBidBookingDetailReader } from "@auction/persistence/interfaces";
import type { ITelephoneBidBookingRepository } from "@auction/persistence/interfaces";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { TelephoneBidBooking } from "@auction/types";
import { err } from "neverthrow";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBidAuthority } from "../testing/fake-bid-authority.js";
import { buildTelephoneBidBookingService } from "./telephone-bid-booking.service.js";

const baseBooking = (): TelephoneBidBooking => ({
  id: "booking-1",
  saleId: "sale-1",
  userId: "user-1",
  buyerLegalEntityId: "le-1",
  phoneE164: "+447700900123",
  lotIds: ["lot-1"],
  authorizedMax: "5000.00",
  status: "requested",
  clerkUserId: null,
  notes: null,
  buyerNotes: null,
  approvedByUserId: null,
  completedLotIds: [],
  limitIncreaseRequestedAt: null,
  limitIncreaseAmount: null,
  cancelledAt: null,
  cancelledByUserId: null,
  cancellationReason: null,
  createdAt: new Date(),
  confirmedAt: null,
  updatedAt: new Date(),
});

function mockRepo(
  overrides: Partial<ITelephoneBidBookingRepository> = {},
): ITelephoneBidBookingRepository {
  return {
    findById: vi.fn(),
    findByIdForUser: vi.fn(),
    findActiveForSaleUserEntity: vi.fn().mockResolvedValue(null),
    findMineForSale: vi.fn(),
    listMineForUser: vi.fn(),
    listForSaleAdmin: vi.fn(),
    listForCurrentLot: vi.fn(),
    insert: vi.fn().mockResolvedValue(baseBooking()),
    update: vi.fn(),
    countBySaleStatus: vi.fn(),
    countGlobalByStatus: vi.fn(),
    closeAllOpenForSale: vi.fn(),
    completeLinesForLot: vi.fn(),
    removeLotFromActiveBookings: vi.fn(),
    ...overrides,
  };
}

function mockLegalEntity() {
  return {
    findActiveMembership: vi.fn().mockResolvedValue({ role: "individual" }),
    findById: vi.fn().mockResolvedValue({ id: "le-1", status: "approved" }),
  } as never;
}

function mockSaleRepo(
  sale: { deliveryMode: string; status: string } | null = {
    deliveryMode: "onsite",
    status: "scheduled",
  },
): ISaleRepository {
  return {
    findById: vi.fn().mockResolvedValue(
      sale
        ? {
            id: "sale-1",
            deliveryMode: sale.deliveryMode,
            status: sale.status,
          }
        : null,
    ),
  } as never;
}

function mockLotRepo(
  lots: Array<{ id: string; saleId: string; deletedAt: null }> = [
    { id: "lot-1", saleId: "sale-1", deletedAt: null },
  ],
): ILotRepository {
  return {
    findByIds: vi.fn().mockResolvedValue(lots),
  } as never;
}

function mockUserPhoneReader(
  overrides: {
    phoneNumber?: string | null;
    phoneNumberVerified?: boolean;
  } = {},
) {
  const phoneNumber = "phoneNumber" in overrides ? overrides.phoneNumber : "+447700900123";
  const phoneNumberVerified =
    "phoneNumberVerified" in overrides ? overrides.phoneNumberVerified : true;

  return {
    findByUserId: vi.fn().mockResolvedValue({
      phoneNumber,
      phoneNumberVerified,
    }),
  } satisfies ITelephoneBookingUserPhoneReader;
}

function mockDetailReader(): ITelephoneBidBookingDetailReader {
  return {
    enrichForUser: vi.fn().mockImplementation(async (booking) => ({
      ...booking,
      saleTitle: "Test sale",
      linkedBids: [],
    })),
  };
}

function createService(input: {
  repo?: ITelephoneBidBookingRepository;
  legalEntity?: ReturnType<typeof mockLegalEntity>;
  sale?: { deliveryMode: string; status: string } | null;
  lots?: Array<{ id: string; saleId: string; deletedAt: null }>;
  phone?: {
    phoneNumber?: string | null;
    phoneNumberVerified?: boolean;
  };
  identityEligibilityGate?: IBidIdentityEligibilityGate;
  bidAuthority?: IBidAuthority;
  domainEventSink?: { publish: ReturnType<typeof vi.fn>; withTx: ReturnType<typeof vi.fn> };
  paddles?: { ensure: ReturnType<typeof vi.fn> };
}) {
  return buildTelephoneBidBookingService({
    paddles: input.paddles ?? null,
    repo: input.repo ?? mockRepo(),
    detailReader: mockDetailReader(),
    saleRepo: mockSaleRepo(input.sale),
    lotRepo: mockLotRepo(input.lots),
    userPhoneReader: mockUserPhoneReader(input.phone),
    legalEntityRepository: input.legalEntity ?? mockLegalEntity(),
    bidAuthority: input.bidAuthority ?? fakeBidAuthority("owner"),
    identityEligibilityGate: input.identityEligibilityGate ?? null,
    domainEventSink: (input.domainEventSink ?? null) as never,
  });
}

function rejectingIdentityGate(error: BidError): IBidIdentityEligibilityGate {
  return {
    assertSelfServiceEligible: vi.fn().mockResolvedValue(err(error)),
    assertValidatedOperatorEligible: vi.fn(),
  };
}

describe("TelephoneBidBookingService", () => {
  let repo: ITelephoneBidBookingRepository;

  beforeEach(() => {
    repo = mockRepo();
  });

  it("records who approved a limit increase and the old and new maximum", async () => {
    const pending = {
      ...baseBooking(),
      authorizedMax: "1000.00",
      limitIncreaseRequestedAt: new Date(),
      limitIncreaseAmount: "2500.00",
    };
    repo = mockRepo({
      findById: vi.fn().mockResolvedValue(pending),
      update: vi.fn().mockResolvedValue({
        ...pending,
        authorizedMax: "2500.00",
        limitIncreaseRequestedAt: null,
        limitIncreaseAmount: null,
      }),
    });
    const domainEventSink = { publish: vi.fn().mockResolvedValue(undefined), withTx: vi.fn() };
    const service = createService({ repo, domainEventSink });

    const result = await service.approveLimitIncrease({
      bookingId: pending.id,
      staffUserId: "clerk-1",
    });

    expect(result.isOk()).toBe(true);
    expect(domainEventSink.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "telephone_booking.limit_increase_approved",
        actorUserId: "clerk-1",
        payload: expect.objectContaining({
          previousAuthorizedMax: "1000.00",
          newAuthorizedMax: "2500.00",
        }),
      }),
    );
  });

  it("rejects request when sale is online", async () => {
    const service = createService({
      repo,
      sale: { deliveryMode: "online", status: "scheduled" },
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("onsite_sale_required");
    }
  });

  it.each(["viewer", "finance", "consignor"] as const)(
    "refuses a telephone line for a %s bidding for the organisation",
    async (role) => {
      const service = createService({
        repo,
        sale: { deliveryMode: "hybrid", status: "scheduled" },
        bidAuthority: fakeBidAuthority(role),
      });
      const result = await service.requestBooking({
        userId: "user-1",
        saleId: "sale-1",
        buyerLegalEntityId: "le-1",
      });
      expect(result.isErr() && result.error.code).toBe("bid_role_not_permitted");
      expect(repo.insert).not.toHaveBeenCalled();
    },
  );

  it("refuses a maximum above a buyer agent's authorisation limit", async () => {
    const service = createService({
      repo,
      sale: { deliveryMode: "hybrid", status: "scheduled" },
      bidAuthority: fakeBidAuthority("buyer_agent", [{ saleId: "sale-1", bidLimit: "1000.00" }]),
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      authorizedMax: 5000,
    });
    expect(result.isErr() && result.error.code).toBe("bid_limit_exceeded");
  });

  it("creates booking for valid hybrid request", async () => {
    const service = createService({
      repo,
      sale: { deliveryMode: "hybrid", status: "scheduled" },
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      lotIds: ["lot-1"],
      authorizedMax: 5000,
    });
    expect(result.isOk()).toBe(true);
    expect(repo.insert).toHaveBeenCalledOnce();
  });

  describe("the bidder's sale paddle", () => {
    const request = {
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      lotIds: ["lot-1"],
    };

    it("is given when the request passes its checks", async () => {
      const paddles = { ensure: vi.fn().mockResolvedValue(undefined) };
      const service = createService({
        repo,
        paddles,
        sale: { deliveryMode: "hybrid", status: "scheduled" },
      });

      const result = await service.requestBooking(request);

      expect(result.isOk()).toBe(true);
      expect(paddles.ensure).toHaveBeenCalledWith({
        userId: "user-1",
        buyerLegalEntityId: "le-1",
        saleId: "sale-1",
      });
    });

    it("is not given to a request the checks refuse", async () => {
      const paddles = { ensure: vi.fn().mockResolvedValue(undefined) };
      const service = createService({
        repo,
        paddles,
        sale: { deliveryMode: "hybrid", status: "scheduled" },
        identityEligibilityGate: rejectingIdentityGate(
          new BidError("blocked", 402, "kyc_required"),
        ),
      });

      const result = await service.requestBooking(request);

      expect(result.isErr()).toBe(true);
      expect(paddles.ensure).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["email_not_verified", 403, /verify your email/i],
    ["kyc_required", 402, /complete identity verification/i],
  ] as const)("rejects request when identity gate fails with %s", async (code, status, message) => {
    const service = createService({
      repo,
      sale: { deliveryMode: "hybrid", status: "scheduled" },
      identityEligibilityGate: rejectingIdentityGate(new BidError("blocked", status, code)),
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error).toMatchObject({ status, code });
      expect(result.error.message).toMatch(message);
    }
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("rejects request without profile phone", async () => {
    const service = createService({
      repo,
      phone: { phoneNumber: null, phoneNumberVerified: false },
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("profile_phone_required");
    }
  });

  it("rejects request with unverified profile phone", async () => {
    const service = createService({
      repo,
      phone: { phoneNumberVerified: false },
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("profile_phone_unverified");
    }
  });

  it("creates booking for valid onsite request", async () => {
    const service = createService({ repo });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      lotIds: ["lot-1"],
      authorizedMax: 5000,
    });
    expect(result.isOk()).toBe(true);
    expect(repo.insert).toHaveBeenCalledOnce();
  });

  it("allows connect_pending buyer entity to request booking", async () => {
    const service = createService({
      repo,
      legalEntity: {
        findActiveMembership: vi.fn().mockResolvedValue({ role: "individual" }),
        findById: vi.fn().mockResolvedValue({ id: "le-1", status: "connect_pending" }),
      } as never,
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      lotIds: ["lot-1"],
      authorizedMax: 5000,
    });
    expect(result.isOk()).toBe(true);
    expect(repo.insert).toHaveBeenCalledOnce();
  });

  it("rejects under_review buyer entity", async () => {
    const service = createService({
      repo,
      legalEntity: {
        findActiveMembership: vi.fn().mockResolvedValue({ role: "individual" }),
        findById: vi.fn().mockResolvedValue({ id: "le-1", status: "under_review" }),
      } as never,
    });
    const result = await service.requestBooking({
      userId: "user-1",
      saleId: "sale-1",
      buyerLegalEntityId: "le-1",
      lotIds: ["lot-1"],
      authorizedMax: 5000,
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("entity_not_authorised");
    }
  });

  it("blocks buyer cancel after confirmed", async () => {
    repo = mockRepo({
      findByIdForUser: vi.fn().mockResolvedValue({ ...baseBooking(), status: "confirmed" }),
    });
    const service = createService({ repo });
    const result = await service.cancelByBuyer({
      bookingId: "booking-1",
      userId: "user-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("invalid_status_transition");
    }
  });

  it("enforces authorized max on telephone bid", async () => {
    repo = mockRepo({
      findById: vi.fn().mockResolvedValue({
        ...baseBooking(),
        status: "confirmed",
        authorizedMax: "1000.00",
      }),
    });
    const service = createService({ repo });
    const result = await service.assertBookingAllowsTelephoneBid({
      bookingId: "booking-1",
      saleId: "sale-1",
      lotId: "lot-1",
      amount: 1500,
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("authorized_max_exceeded");
      // The maximum travels with the refusal so the clerk is told it.
      expect(result.error.details).toEqual({ limitKind: "telephone", limit: "1000.00" });
    }
  });

  it("allows telephone bid when lot is in booking scope", async () => {
    repo = mockRepo({
      findById: vi.fn().mockResolvedValue({
        ...baseBooking(),
        status: "confirmed",
        lotIds: ["lot-1"],
      }),
    });
    const service = createService({ repo });
    const result = await service.assertBookingAllowsTelephoneBid({
      bookingId: "booking-1",
      saleId: "sale-1",
      lotId: "lot-1",
      amount: 500,
    });
    expect(result.isOk()).toBe(true);
  });

  it("allows telephone bid when booking has no lot scope", async () => {
    repo = mockRepo({
      findById: vi.fn().mockResolvedValue({
        ...baseBooking(),
        status: "confirmed",
        lotIds: [],
      }),
    });
    const service = createService({ repo });
    const result = await service.assertBookingAllowsTelephoneBid({
      bookingId: "booking-1",
      saleId: "sale-1",
      lotId: "lot-99",
      amount: 500,
    });
    expect(result.isOk()).toBe(true);
  });

  it("rejects telephone bid when lot is outside booking scope", async () => {
    repo = mockRepo({
      findById: vi.fn().mockResolvedValue({
        ...baseBooking(),
        status: "confirmed",
        lotIds: ["lot-1"],
      }),
    });
    const service = createService({ repo });
    const result = await service.assertBookingAllowsTelephoneBid({
      bookingId: "booking-1",
      saleId: "sale-1",
      lotId: "lot-2",
      amount: 500,
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("lot_not_in_booking");
    }
  });
});
