import type { ISaleRegistrationCheckInReader } from "@auction/persistence/interfaces";
import type {
  CheckInWithPaddleResult,
  CheckInWrittenHook,
  ISaleroomCheckInRepository,
} from "@auction/persistence/interfaces";
import {
  CheckInBidLimitLockedError,
  PaddleTakenError,
  RegistrationNotCheckInEligibleError,
} from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { LegalEntity } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBidAuthority } from "../testing/fake-bid-authority.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { PaddleService } from "./paddle.service.js";
import { SaleroomCheckInEligibilityValidator } from "./saleroom-check-in-eligibility.validator.js";
import { SaleroomCheckInService } from "./saleroom-check-in.service.js";

const saleId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const entityId = "00000000-0000-4000-8000-0000000000e1";
const staffId = "00000000-0000-4000-8000-0000000000f1";
const registrationId = "00000000-0000-4000-8000-0000000000a1";

function mockReader(
  sale: { deliveryMode: string; status: string } | null,
  user: {
    emailVerified: boolean;
    kycStatus: string;
    suspendedAt: Date | null;
  } | null,
): ISaleRegistrationCheckInReader {
  return {
    findSaleForCheckIn: vi
      .fn()
      .mockResolvedValue(
        sale ? { id: saleId, deliveryMode: sale.deliveryMode, status: sale.status } : null,
      ),
    findUserForCheckIn: vi.fn().mockResolvedValue(
      user
        ? {
            id: userId,
            emailVerified: user.emailVerified,
            kycStatus: user.kycStatus,
            suspendedAt: user.suspendedAt,
          }
        : null,
    ),
  };
}

function mockRepo(overrides: Partial<ISaleroomCheckInRepository> = {}): ISaleroomCheckInRepository {
  return {
    searchCandidates: vi.fn().mockResolvedValue([]),
    checkInWithPaddle: vi.fn().mockResolvedValue({
      registrationId,
      paddleNumber: 205,
      checkedInAt: new Date("2026-06-15T12:00:00.000Z"),
      previousStatus: null,
      bidLimit: "50000.00",
    }),
    ...overrides,
  };
}

function mockLegalEntityRepo(
  overrides: Partial<ILegalEntityRepository> = {},
): ILegalEntityRepository {
  const entity = {
    id: entityId,
    displayName: "Jane Collector",
    legalName: null,
    slug: "jane",
    kind: "individual" as const,
    subkind: "private_collector" as const,
    createdByUserId: userId,
    status: "approved" as const,
    statusChangedAt: null,
    statusChangedByUserId: null,
    stripeConnectAccountId: null,
    stripeCustomerId: null,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    stripeConnectRequirementsCurrentlyDue: [],
    stripeConnectRequirementsErrors: [],
    stripeConnectDisabledReason: null,
    xeroContactId: null,
    vatNumber: null,
    marginSchemeEligible: false,
    isLaxManaged: false,
    platformFeeBps: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } satisfies LegalEntity;
  return {
    findById: vi.fn().mockResolvedValue(entity),
    findByIds: vi.fn(),
    listActiveMembershipsForUser: vi.fn(),
    findActiveMembership: vi.fn().mockResolvedValue({
      legalEntityId: entityId,
      userId,
      role: "owner",
      isPrimaryAdmin: true,
    }),
    listImpersonationNoticeRecipientEmails: vi.fn(),
    setXeroContactId: vi.fn(),
    setStripeCustomerId: vi.fn(),
    findPrimaryAddressForXero: vi.fn(),
    ...overrides,
  } as ILegalEntityRepository;
}

function mockPaddleService(overrides: Partial<PaddleService> = {}): PaddleService {
  return {
    invalidateRosterCache: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as PaddleService;
}

/** The sink the service binds to the check-in transaction publishes through this same mock. */
function mockEvents(): IDomainEventSink {
  const sink = { publish: vi.fn().mockResolvedValue(undefined) } as unknown as IDomainEventSink;
  (sink as { withTx: unknown }).withTx = vi.fn().mockReturnValue(sink);
  return sink;
}

/** A repository that writes the registration, then runs the in-transaction hook as the real one does. */
function writingRepo(result: CheckInWithPaddleResult) {
  return {
    checkInWithPaddle: vi.fn(async (_input: unknown, onWritten?: CheckInWrittenHook) => {
      await onWritten?.({} as never, result);
      return result;
    }),
  };
}

function buildService(
  sale: { deliveryMode: string; status: string } | null,
  user: {
    emailVerified: boolean;
    kycStatus: string;
    suspendedAt: Date | null;
  } | null,
  repoOverrides: Partial<ISaleroomCheckInRepository> = {},
  legalEntityOverrides: Partial<ILegalEntityRepository> = {},
  events: IDomainEventSink = mockEvents(),
) {
  const eligibility = new SaleroomCheckInEligibilityValidator(
    mockReader(sale, user),
    mockLegalEntityRepo(legalEntityOverrides),
    fakeBidAuthority("owner"),
  );
  return new SaleroomCheckInService(
    mockRepo(repoOverrides),
    eligibility,
    mockPaddleService(),
    events,
  );
}

describe("SaleroomCheckInService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checkInBidder happy path assigns paddle", async () => {
    const paddleService = mockPaddleService();
    const eligibility = new SaleroomCheckInEligibilityValidator(
      mockReader(
        { deliveryMode: "hybrid", status: "active" },
        {
          emailVerified: true,
          kycStatus: "approved",
          suspendedAt: null,
        },
      ),
      mockLegalEntityRepo(),
      fakeBidAuthority("owner"),
    );
    const svc = new SaleroomCheckInService(mockRepo(), eligibility, paddleService, mockEvents());

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
      bidLimit: 50000,
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.paddleNumber).toBe(205);
      expect(result.value.registrationId).toBe(registrationId);
    }
    expect(paddleService.invalidateRosterCache).toHaveBeenCalledWith(saleId);
  });

  it("rejects non-saleroom sale", async () => {
    const svc = buildService(
      { deliveryMode: "online", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("sale_not_saleroom");
    }
  });

  it("rejects when KYC not approved", async () => {
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "pending",
        suspendedAt: null,
      },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("kyc_required");
    }
  });

  it("allows connect_pending buyer entity to check in", async () => {
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      {},
      {
        findById: vi.fn().mockResolvedValue({
          id: entityId,
          displayName: "Jane Collector",
          legalName: null,
          slug: "jane",
          kind: "individual" as const,
          subkind: "private_collector" as const,
          createdByUserId: userId,
          status: "connect_pending" as const,
          statusChangedAt: null,
          statusChangedByUserId: null,
          stripeConnectAccountId: null,
          stripeCustomerId: null,
          stripeConnectChargesEnabled: false,
          stripeConnectPayoutsEnabled: false,
          stripeConnectRequirementsCurrentlyDue: [],
          stripeConnectRequirementsErrors: [],
          stripeConnectDisabledReason: null,
          xeroContactId: null,
          vatNumber: null,
          marginSchemeEligible: false,
          isLaxManaged: false,
          platformFeeBps: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
    });

    expect(result.isOk()).toBe(true);
  });

  it("rejects under_review buyer entity", async () => {
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      {},
      {
        findById: vi.fn().mockResolvedValue({
          id: entityId,
          displayName: "Jane Collector",
          legalName: null,
          slug: "jane",
          kind: "individual" as const,
          subkind: "private_collector" as const,
          createdByUserId: userId,
          status: "under_review" as const,
          statusChangedAt: null,
          statusChangedByUserId: null,
          stripeConnectAccountId: null,
          stripeCustomerId: null,
          stripeConnectChargesEnabled: false,
          stripeConnectPayoutsEnabled: false,
          stripeConnectRequirementsCurrentlyDue: [],
          stripeConnectRequirementsErrors: [],
          stripeConnectDisabledReason: null,
          xeroContactId: null,
          vatNumber: null,
          marginSchemeEligible: false,
          isLaxManaged: false,
          platformFeeBps: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("entity_not_authorised");
    }
  });

  it("forwards an explicit paddle number to the repository", async () => {
    const checkInWithPaddle = vi.fn().mockResolvedValue({
      registrationId,
      paddleNumber: 142,
      checkedInAt: new Date("2026-06-15T12:00:00.000Z"),
    });
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      { checkInWithPaddle },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
      paddleNumber: 142,
    });

    expect(result.isOk()).toBe(true);
    expect(checkInWithPaddle).toHaveBeenCalledWith(
      expect.objectContaining({ requestedPaddleNumber: 142 }),
      expect.any(Function),
    );
  });

  it("auto-assigns (null requestedPaddleNumber) when none is provided", async () => {
    const checkInWithPaddle = vi.fn().mockResolvedValue({
      registrationId,
      paddleNumber: 205,
      checkedInAt: new Date("2026-06-15T12:00:00.000Z"),
    });
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      { checkInWithPaddle },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
      bidLimit: 1000,
    });

    expect(result.isOk()).toBe(true);
    expect(checkInWithPaddle).toHaveBeenCalledWith(
      expect.objectContaining({ requestedPaddleNumber: null }),
      expect.any(Function),
    );
  });

  it("mark present without paddle forwards assignPaddle false", async () => {
    const checkInWithPaddle = vi.fn().mockResolvedValue({
      registrationId,
      paddleNumber: null,
      checkedInAt: new Date("2026-06-15T12:00:00.000Z"),
    });
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      { checkInWithPaddle },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
      assignPaddle: false,
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.paddleNumber).toBeNull();
    }
    expect(checkInWithPaddle).toHaveBeenCalledWith(
      expect.objectContaining({ assignPaddle: false, requestedPaddleNumber: null }),
      expect.any(Function),
    );
  });

  it("maps paddle conflict to paddle_taken", async () => {
    const svc = buildService(
      { deliveryMode: "hybrid", status: "active" },
      {
        emailVerified: true,
        kycStatus: "approved",
        suspendedAt: null,
      },
      {
        checkInWithPaddle: vi.fn().mockRejectedValue(new PaddleTakenError()),
      },
    );

    const result = await svc.checkInBidder({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staffId,
      paddleNumber: 142,
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("paddle_taken");
      expect(result.error.status).toBe(409);
    }
  });

  describe("a check-in is a staff decision on the registration", () => {
    const okUser = { emailVerified: true, kycStatus: "approved", suspendedAt: null };
    const hybridSale = { deliveryMode: "hybrid", status: "active" };
    const input = { saleId, userId, buyerLegalEntityId: entityId, decidedByUserId: staffId };

    it("records the approval with the staff actor when the check-in creates or approves the registration", async () => {
      for (const previousStatus of [null, "pending"] as const) {
        const events = mockEvents();
        const svc = buildService(
          hybridSale,
          okUser,
          writingRepo({
            registrationId,
            paddleNumber: 205,
            checkedInAt: new Date(),
            previousStatus,
            bidLimit: "500.00",
            previousPaddleNumber: 205,
            limitSetAtDesk: null,
          }),
          {},
          events,
        );
        const result = await svc.checkInBidder({ ...input, bidLimit: 500 });
        expect(result.isOk()).toBe(true);
        expect(events.publish).toHaveBeenCalledWith(
          expect.objectContaining({
            aggregateType: "sale_registration",
            aggregateId: registrationId,
            eventType: "sale_registration.decided",
            actorUserId: staffId,
            payload: expect.objectContaining({
              decision: "approved",
              bidLimit: "500.00",
              paddleNumber: 205,
              source: "saleroom_check_in",
            }),
          }),
        );
      }
    });

    it("publishes no decision when the registration was already approved", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        writingRepo({
          registrationId,
          paddleNumber: 205,
          checkedInAt: new Date(),
          previousStatus: "approved",
          bidLimit: "500.00",
          previousPaddleNumber: 205,
          limitSetAtDesk: null,
        }),
        {},
        events,
      );
      expect((await svc.checkInBidder(input)).isOk()).toBe(true);
      expect(events.publish).not.toHaveBeenCalled();
    });

    it("records the limit staff set when the check-in creates the registration, as the bid-limit screen does", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        writingRepo({
          registrationId,
          paddleNumber: 205,
          checkedInAt: new Date(),
          previousStatus: null,
          bidLimit: "500.00",
          previousPaddleNumber: 205,
          limitSetAtDesk: null,
        }),
        {},
        events,
      );
      expect((await svc.checkInBidder({ ...input, bidLimit: 500 })).isOk()).toBe(true);
      expect(events.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "sale_registration.bid_limit_changed",
          actorUserId: staffId,
          payload: expect.objectContaining({ previousLimit: null, limit: "500.00" }),
        }),
      );
    });

    it("records no limit change when the check-in sets no limit or approves an existing registration", async () => {
      for (const [previousStatus, bidLimit] of [
        [null, null],
        ["pending", "500.00"],
      ] as const) {
        const events = mockEvents();
        const svc = buildService(
          hybridSale,
          okUser,
          writingRepo({
            registrationId,
            paddleNumber: 205,
            checkedInAt: new Date(),
            previousStatus,
            bidLimit,
            previousPaddleNumber: 205,
            limitSetAtDesk: null,
          }),
          {},
          events,
        );
        expect((await svc.checkInBidder(input)).isOk()).toBe(true);
        const types = (events.publish as ReturnType<typeof vi.fn>).mock.calls.map(
          ([event]) => (event as { eventType: string }).eventType,
        );
        expect(types).toEqual(["sale_registration.decided"]);
      }
    });

    it("publishes through the sink bound to the check-in transaction, and fails the check-in when the write fails", async () => {
      const tx = { marker: "check-in-tx" };
      const boundPublish = vi.fn().mockRejectedValue(new Error("outbox unavailable"));
      const events = {
        publish: vi.fn(),
        withTx: vi.fn().mockReturnValue({ publish: boundPublish }),
      } as unknown as IDomainEventSink;
      const result = {
        registrationId,
        paddleNumber: 205,
        checkedInAt: new Date(),
        previousStatus: null,
        bidLimit: null,
        previousPaddleNumber: 205,
        limitSetAtDesk: null,
      } as const;
      const svc = buildService(
        hybridSale,
        okUser,
        {
          checkInWithPaddle: vi.fn(async (_input: unknown, onWritten?: CheckInWrittenHook) => {
            await onWritten?.(tx as never, result);
            return result;
          }),
        },
        {},
        events,
      );
      await expect(svc.checkInBidder(input)).rejects.toThrow("outbox unavailable");
      expect(events.withTx).toHaveBeenCalledWith(tx);
      expect(events.publish).not.toHaveBeenCalled();
    });

    it("refuses a rejected registration with 409 and publishes nothing", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        {
          checkInWithPaddle: vi
            .fn()
            .mockRejectedValue(new RegistrationNotCheckInEligibleError("rejected")),
        },
        {},
        events,
      );
      const result = await svc.checkInBidder(input);
      expect(result.isErr() && result.error).toMatchObject({
        status: 409,
        code: "registration_not_check_in_eligible",
      });
      expect(events.publish).not.toHaveBeenCalled();
    });

    it("records the paddle the check-in gave, with the staff actor and the check-in trigger", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        writingRepo({
          registrationId,
          paddleNumber: 205,
          checkedInAt: new Date(),
          previousStatus: "approved",
          bidLimit: null,
          previousPaddleNumber: null,
          limitSetAtDesk: null,
        }),
        {},
        events,
      );
      expect((await svc.checkInBidder(input)).isOk()).toBe(true);
      expect(events.publish).toHaveBeenCalledTimes(1);
      expect(events.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "sale_registration.paddle_assigned",
          aggregateId: registrationId,
          actorUserId: staffId,
          payload: {
            saleId,
            registrationId,
            userId,
            buyerLegalEntityId: entityId,
            paddleNumber: 205,
            previousPaddleNumber: null,
            trigger: "check_in",
          },
        }),
      );
    });

    it("records no paddle event when the bidder is checked in with the paddle they already hold", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        writingRepo({
          registrationId,
          paddleNumber: 205,
          checkedInAt: new Date(),
          previousStatus: "approved",
          bidLimit: null,
          previousPaddleNumber: 205,
          limitSetAtDesk: null,
        }),
        {},
        events,
      );
      expect((await svc.checkInBidder(input)).isOk()).toBe(true);
      expect(events.publish).not.toHaveBeenCalled();
    });

    it("records the limit the desk set on an automatic registration, with the limit it replaced", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        writingRepo({
          registrationId,
          paddleNumber: 205,
          checkedInAt: new Date(),
          previousStatus: "approved",
          bidLimit: "750.00",
          previousPaddleNumber: 205,
          limitSetAtDesk: { previousLimit: null, limit: "750.00" },
        }),
        {},
        events,
      );
      expect((await svc.checkInBidder({ ...input, bidLimit: 750 })).isOk()).toBe(true);
      expect(events.publish).toHaveBeenCalledTimes(1);
      expect(events.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "sale_registration.bid_limit_changed",
          actorUserId: staffId,
          payload: expect.objectContaining({
            previousLimit: null,
            limit: "750.00",
            source: "saleroom_check_in",
          }),
        }),
      );
    });

    it("refuses a different bid limit on an existing registration with 409", async () => {
      const events = mockEvents();
      const svc = buildService(
        hybridSale,
        okUser,
        { checkInWithPaddle: vi.fn().mockRejectedValue(new CheckInBidLimitLockedError()) },
        {},
        events,
      );
      const result = await svc.checkInBidder({ ...input, bidLimit: 999999 });
      expect(result.isErr() && result.error).toMatchObject({
        status: 409,
        code: "bid_limit_change_not_allowed",
      });
      expect(events.publish).not.toHaveBeenCalled();
    });
  });
});
