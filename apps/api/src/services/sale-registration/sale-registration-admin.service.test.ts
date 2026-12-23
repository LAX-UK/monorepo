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

/**
 * A registration held in memory. Rejections and limit changes are compare-and-set on the status,
 * like the repository's. `approveWithPaddle` behaves like its transaction: the status moves only
 * while pending, and what the hook publishes through the transaction's sink is kept only when
 * the whole approval succeeds.
 */
function setup(found: ReturnType<typeof row> | null, options: { allocationError?: Error } = {}) {
  let current = found;
  const cas = (from: string, patch: Record<string, unknown>) => {
    if (!current || current.status !== from) return null;
    current = { ...current, ...patch };
    return current;
  };
  let nextPaddle = 100;
  const staged: unknown[] = [];
  const committed: Array<{ eventType: string; payload: Record<string, unknown> }> = [];
  const registrationRepo = {
    findByIdAndSale: vi.fn(async () => current),
    approveWithPaddle: vi.fn(
      async (
        _id: string,
        _by: string,
        hook?: (tx: unknown, approved: unknown) => Promise<void>,
      ) => {
        if (!current || current.status !== "pending") return null;
        if (options.allocationError) throw options.allocationError;
        const paddle = { paddleNumber: nextPaddle++, outcome: "assigned" as const };
        const approved = {
          registration: { ...current, status: "approved", paddleNumber: paddle.paddleNumber },
          paddle,
        };
        staged.length = 0;
        // The row lock: a second approval sees the new status at once and loses.
        const before = current;
        current = approved.registration;
        try {
          await hook?.({}, approved);
        } catch (error) {
          current = before;
          throw error;
        }
        committed.push(...(staged as typeof committed));
        return approved;
      },
    ),
    setRejected: vi.fn(async () => cas("pending", { status: "rejected" })),
    updateBidLimit: vi.fn(async (_id: string, bidLimit: string | null) => {
      const previousBidLimit = current?.bidLimit ?? null;
      const changed = cas("approved", { bidLimit });
      return changed ? { row: changed, previousBidLimit } : null;
    }),
  };
  const events = {
    publish: vi.fn(async () => undefined),
    withTx: vi.fn(() => ({
      publish: vi.fn(async (event: unknown) => {
        staged.push(event);
      }),
      withTx: vi.fn(),
    })),
  } as unknown as IDomainEventSink & { publish: ReturnType<typeof vi.fn> };
  const ctx = createSaleRegistrationContext({
    registrationRepo: registrationRepo as unknown as ISaleRegistrationRepository,
    saleRepo: {} as never,
    legalEntityRepository: {} as never,
  });
  return {
    service: new SaleRegistrationAdminService(ctx, events),
    registrationRepo,
    events,
    committed,
  };
}

describe("SaleRegistrationAdminService decisions", () => {
  const approveInput = { saleId: SALE, registrationId: "reg-1", decidedByUserId: STAFF };

  it("publishes an approval with the bidding limit and the paddle it carries, in the approval's transaction", async () => {
    const { service, events, committed } = setup(row({ bidLimit: "5000.00" }));
    const result = await service.approve(approveInput);
    expect(result.isOk()).toBe(true);
    const decided = committed.find((e) => e.eventType === "sale_registration.decided");
    expect(decided).toEqual(
      expect.objectContaining({
        aggregateType: "sale_registration",
        aggregateId: "reg-1",
        actorUserId: STAFF,
        payload: {
          saleId: SALE,
          userId: "user-1",
          buyerLegalEntityId: ENTITY,
          decision: "approved",
          bidLimit: "5000.00",
          paddleNumber: 100,
        },
      }),
    );
    // Nothing is published outside the transaction.
    expect(events.publish).not.toHaveBeenCalled();
  });

  it("records the paddle given at approval, with the staff actor and no previous number", async () => {
    const { service, committed } = setup(row());
    await service.approve(approveInput);
    const assigned = committed.find((e) => e.eventType === "sale_registration.paddle_assigned");
    expect(assigned).toEqual(
      expect.objectContaining({
        actorUserId: STAFF,
        payload: expect.objectContaining({
          registrationId: "reg-1",
          paddleNumber: 100,
          previousPaddleNumber: null,
          trigger: "approval",
        }),
      }),
    );
  });

  it("records no assignment when the bidder keeps the paddle they held before", async () => {
    const { service, events, registrationRepo } = setup(row());
    registrationRepo.approveWithPaddle.mockImplementationOnce((async (
      _id: string,
      _by: string,
      hook?: (tx: unknown, approved: unknown) => Promise<void>,
    ) => {
      const approved = {
        registration: row({ status: "approved", paddleNumber: 120 }),
        paddle: { paddleNumber: 120, outcome: "kept" },
      };
      await hook?.({}, approved);
      return approved;
    }) as never);
    await service.approve(approveInput);
    const sink = (events.withTx as ReturnType<typeof vi.fn>).mock.results[0]?.value as {
      publish: ReturnType<typeof vi.fn>;
    };
    const types = sink.publish.mock.calls.map(
      ([event]) => (event as { eventType: string }).eventType,
    );
    expect(types).toEqual(["sale_registration.decided"]);
  });

  it("approves twice at once with one paddle and one decision", async () => {
    const { service, committed } = setup(row());
    const [a, b] = await Promise.all([
      service.approve(approveInput),
      service.approve(approveInput),
    ]);
    expect([a.isOk(), b.isOk()].filter(Boolean)).toHaveLength(1);
    const loser = a.isErr() ? a : b;
    expect(loser.isErr() && loser.error).toEqual(
      expect.objectContaining({ status: 409, code: "registration_already_decided" }),
    );
    expect(committed.filter((e) => e.eventType === "sale_registration.decided")).toHaveLength(1);
    expect(
      committed.filter((e) => e.eventType === "sale_registration.paddle_assigned"),
    ).toHaveLength(1);
  });

  it("answers 409 and leaves the request pending when no paddle can be taken", async () => {
    const { SalePaddleTakenError } = await import("@auction/persistence/interfaces");
    const { service, committed, registrationRepo } = setup(row(), {
      allocationError: new SalePaddleTakenError(),
    });
    const result = await service.approve(approveInput);
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({ status: 409, code: "paddle_taken" }),
    );
    expect(committed).toEqual([]);
    expect((await registrationRepo.findByIdAndSale())?.status).toBe("pending");
  });

  it("says when every number in the sale is used", async () => {
    const { SalePaddleExhaustedError } = await import("@auction/persistence/interfaces");
    const { service } = setup(row(), { allocationError: new SalePaddleExhaustedError() });
    const result = await service.approve(approveInput);
    expect(result.isErr() && result.error).toEqual(
      expect.objectContaining({ status: 409, code: "paddle_numbers_exhausted" }),
    );
  });

  it("lets an unexpected failure through instead of calling it a paddle problem", async () => {
    const { service } = setup(row(), { allocationError: new Error("connection lost") });
    await expect(service.approve(approveInput)).rejects.toThrow("connection lost");
  });

  it("saves neither the approval nor its events when recording them fails", async () => {
    const { service, committed, registrationRepo, events } = setup(row());
    events.withTx = vi.fn(() => ({
      publish: vi.fn(async () => {
        throw new Error("event store down");
      }),
      withTx: vi.fn(),
    })) as never;
    await expect(service.approve(approveInput)).rejects.toThrow("event store down");
    expect(committed).toEqual([]);
    expect((await registrationRepo.findByIdAndSale())?.status).toBe("pending");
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
    const { service, events, committed } = setup(row());
    const input = { saleId: SALE, registrationId: "reg-1", decidedByUserId: STAFF };

    const [approved, rejected] = await Promise.all([service.approve(input), service.reject(input)]);

    expect([approved.isOk(), rejected.isOk()].filter(Boolean)).toHaveLength(1);
    const loser = approved.isErr() ? approved : rejected;
    expect(loser.isErr() && loser.error).toEqual(
      expect.objectContaining({ status: 409, currentStatus: expect.any(String) }),
    );
    const decisions =
      events.publish.mock.calls.length +
      committed.filter((e) => e.eventType === "sale_registration.decided").length;
    expect(decisions).toBe(1);
  });

  it("reports the state it lost to when the write finds the registration already moved", async () => {
    const { service, events, registrationRepo } = setup(row());
    // The read still shows pending, but the bidder withdrew before the write landed.
    registrationRepo.approveWithPaddle.mockImplementationOnce(async () => {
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
