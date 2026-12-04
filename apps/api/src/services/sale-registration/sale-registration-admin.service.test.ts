import type { ISaleRegistrationRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { SaleRegistrationAdminService } from "./sale-registration-admin.service.js";
import { createSaleRegistrationContext } from "./sale-registration-context.js";

const SALE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF = "staff-1";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "reg-1",
    saleId: SALE,
    userId: "user-1",
    buyerLegalEntityId: ENTITY,
    status: "pending",
    bidLimit: null,
    ...overrides,
  };
}

/** A registration held in memory; each write is a compare-and-set on the status, like the repository's. */
function setup(found: ReturnType<typeof row> | null) {
  let current = found;
  const cas = (from: string, patch: Record<string, unknown>) => {
    if (!current || current.status !== from) return null;
    current = { ...current, ...patch };
    return current;
  };
  const registrationRepo = {
    findByIdAndSale: vi.fn(async () => current),
    setApproved: vi.fn(async () => cas("pending", { status: "approved" })),
    setRejected: vi.fn(async () => cas("pending", { status: "rejected" })),
    updateBidLimit: vi.fn(async (_id: string, bidLimit: string | null) => {
      const previousBidLimit = current?.bidLimit ?? null;
      const changed = cas("approved", { bidLimit });
      return changed ? { row: changed, previousBidLimit } : null;
    }),
  };
  const events = {
    publish: vi.fn(async () => undefined),
    withTx: vi.fn(),
  } satisfies IDomainEventSink;
  const ctx = createSaleRegistrationContext({
    registrationRepo: registrationRepo as unknown as ISaleRegistrationRepository,
    saleRepo: {} as never,
    legalEntityRepository: {} as never,
  });
  return { service: new SaleRegistrationAdminService(ctx, events), registrationRepo, events };
}

describe("SaleRegistrationAdminService decisions", () => {
  it("publishes an approval with the bidding limit it carries", async () => {
    const { service, events } = setup(row({ bidLimit: "5000.00" }));
    const result = await service.approve({
      saleId: SALE,
      registrationId: "reg-1",
      decidedByUserId: STAFF,
    });
    expect(result.isOk()).toBe(true);
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: "sale_registration",
        aggregateId: "reg-1",
        eventType: "sale_registration.decided",
        actorUserId: STAFF,
        payload: {
          saleId: SALE,
          userId: "user-1",
          buyerLegalEntityId: ENTITY,
          decision: "approved",
          bidLimit: "5000.00",
        },
      }),
    );
  });

  it("publishes a decline with the reason staff gave", async () => {
    const { service, events } = setup(row());
    await service.reject({
      saleId: SALE,
      registrationId: "reg-1",
      decidedByUserId: STAFF,
      reason: "We could not verify your identity.",
    });
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "sale_registration.decided",
        payload: expect.objectContaining({
          decision: "declined",
          reason: "We could not verify your identity.",
        }),
      }),
    );
  });

  it("answers 409 with the current state and publishes nothing when it is already decided", async () => {
    const { service, events, registrationRepo } = setup(row({ status: "approved" }));
    const result = await service.reject({
      saleId: SALE,
      registrationId: "reg-1",
      decidedByUserId: STAFF,
    });
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({
        status: 409,
        message: "Someone else has already decided this registration",
        currentStatus: "approved",
      }),
    );
    expect(registrationRepo.setRejected).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it("will not approve or reject a registration the bidder withdrew", async () => {
    const { service, events } = setup(row({ status: "withdrawn" }));
    const input = { saleId: SALE, registrationId: "reg-1", decidedByUserId: STAFF };
    const approved = await service.approve(input);
    const rejected = await service.reject(input);
    for (const result of [approved, rejected]) {
      expect(result.isErr() && result.error).toEqual(
        expect.objectContaining({ status: 409, currentStatus: "withdrawn" }),
      );
    }
    expect(events.publish).not.toHaveBeenCalled();
  });

  it("lets one of two simultaneous opposite decisions win and tells the bidder once", async () => {
    const { service, events } = setup(row());
    const input = { saleId: SALE, registrationId: "reg-1", decidedByUserId: STAFF };

    const [approved, rejected] = await Promise.all([service.approve(input), service.reject(input)]);

    expect([approved.isOk(), rejected.isOk()].filter(Boolean)).toHaveLength(1);
    const loser = approved.isErr() ? approved : rejected;
    expect(loser.isErr() && loser.error).toEqual(
      expect.objectContaining({ status: 409, currentStatus: expect.any(String) }),
    );
    expect(events.publish).toHaveBeenCalledTimes(1);
  });

  it("reports the state it lost to when the write finds the registration already moved", async () => {
    const { service, events, registrationRepo } = setup(row());
    // The read still shows pending, but the bidder withdrew before the write landed.
    registrationRepo.setApproved.mockImplementationOnce(async () => {
      registrationRepo.findByIdAndSale.mockResolvedValueOnce(row({ status: "withdrawn" }));
      return null as never;
    });
    const result = await service.approve({
      saleId: SALE,
      registrationId: "reg-1",
      decidedByUserId: STAFF,
    });
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({ status: 409, currentStatus: "withdrawn" }),
    );
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe("SaleRegistrationAdminService.updateBidLimit", () => {
  it("publishes the previous and new limit", async () => {
    const { service, events } = setup(row({ status: "approved", bidLimit: "1000.00" }));
    await service.updateBidLimit({
      saleId: SALE,
      registrationId: "reg-1",
      bidLimit: 2500,
      decidedByUserId: STAFF,
    });
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "sale_registration.bid_limit_changed",
        payload: expect.objectContaining({ previousLimit: "1000.00", limit: "2500.00" }),
      }),
    );
  });

  it("stays quiet when the limit did not change", async () => {
    const { service, events } = setup(row({ status: "approved", bidLimit: "1000.00" }));
    await service.updateBidLimit({
      saleId: SALE,
      registrationId: "reg-1",
      bidLimit: 1000,
      decidedByUserId: STAFF,
    });
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe("SaleRegistrationAdminService.updateBidLimit conflicts", () => {
  it("answers 409 and publishes nothing when the registration is no longer approved", async () => {
    const { service, events } = setup(row({ status: "withdrawn", bidLimit: "1000.00" }));
    const result = await service.updateBidLimit({
      saleId: SALE,
      registrationId: "reg-1",
      bidLimit: 2500,
      decidedByUserId: STAFF,
    });
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({ status: 409, currentStatus: "withdrawn" }),
    );
    expect(events.publish).not.toHaveBeenCalled();
  });
});

describe("SaleRegistrationAdminService.updateBidLimit event", () => {
  it("reports the limit the write replaced, not the one read earlier", async () => {
    const { service, events, registrationRepo } = setup(
      row({ status: "approved", bidLimit: "1000.00" }),
    );
    // Another change lands between this request's read and its write.
    registrationRepo.updateBidLimit.mockImplementationOnce((async () => ({
      row: row({ status: "approved", bidLimit: "2500.00" }),
      previousBidLimit: "1800.00",
    })) as never);
    await service.updateBidLimit({
      saleId: SALE,
      registrationId: "reg-1",
      bidLimit: 2500,
      decidedByUserId: STAFF,
    });
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ previousLimit: "1800.00", limit: "2500.00" }),
      }),
    );
  });

  it("gives the 409 a code the screen can act on", async () => {
    const { service } = setup(row({ status: "rejected" }));
    const result = await service.updateBidLimit({
      saleId: SALE,
      registrationId: "reg-1",
      bidLimit: 2500,
      decidedByUserId: STAFF,
    });
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({ status: 409, code: "registration_not_approved" }),
    );
  });
});
