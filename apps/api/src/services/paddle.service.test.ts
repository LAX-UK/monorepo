import type { IBidAuthority } from "@auction/bidding-runtime";
import {
  SalePaddleExhaustedError,
  SalePaddleRegistrationNotFoundError,
  SalePaddleTakenError,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../lib/errors.js";
import { fakeBidAuthority } from "../testing/fake-bid-authority.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import { PaddleService } from "./paddle.service.js";

/** A sink whose transaction-bound copy publishes through the same mock. */
function mockEvents(): IDomainEventSink {
  const sink = { publish: vi.fn().mockResolvedValue(undefined) } as unknown as IDomainEventSink;
  (sink as { withTx: unknown }).withTx = vi.fn().mockReturnValue(sink);
  return sink;
}

function createPaddleService(
  overrides: {
    repo?: Record<string, ReturnType<typeof vi.fn>>;
    lotRepo?: Record<string, ReturnType<typeof vi.fn>>;
    cache?: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      del: ReturnType<typeof vi.fn>;
    } | null;
    bidAuthority?: IBidAuthority;
    entityStatus?: string;
    events?: IDomainEventSink;
  } = {},
) {
  const repo = {
    findRegistrationById: vi.fn(),
    changePaddle: vi.fn(),
    undoCheckIn: vi.fn(),
    listRosterForSale: vi.fn(),
    findBySaleAndPaddle: vi.fn(),
    ...overrides.repo,
  };

  const lotRepo = {
    findById: vi.fn(),
    ...overrides.lotRepo,
  };

  return new PaddleService(
    repo as never,
    lotRepo as never,
    overrides.cache ?? null,
    overrides.bidAuthority ?? fakeBidAuthority("owner"),
    {
      findById: vi.fn().mockResolvedValue({ status: overrides.entityStatus ?? "approved" }),
    } as never,
    overrides.events ?? mockEvents(),
  );
}

describe("PaddleService.changePaddle", () => {
  it("returns conflict when paddle is already taken", async () => {
    const service = createPaddleService({
      repo: {
        findRegistrationById: vi.fn().mockResolvedValue({
          id: "reg-1",
          status: "approved",
          kycStatus: "approved",
          paddleNumber: null,
          preferredPaddleNumber: 205,
          userId: "user-1",
        }),
        changePaddle: vi.fn().mockRejectedValue(new SalePaddleTakenError()),
      },
    });

    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      paddleNumber: 205,
      clerkUserId: "staff-1",
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.status).toBe(409);
      expect(result.error.code).toBe("paddle_taken");
    }
  });
});

describe("PaddleService.changePaddle through the allocator", () => {
  const registration = {
    id: "reg-1",
    status: "approved",
    kycStatus: "approved",
    paddleNumber: null,
    preferredPaddleNumber: null,
    userId: "user-1",
    buyerLegalEntityId: "le-1",
  };

  it("hands the requested number to the repository and reports the number it was given", async () => {
    const changePaddle = vi
      .fn()
      .mockResolvedValue({ paddleNumber: 205, outcome: "assigned", previousPaddleNumber: null });
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(registration), changePaddle },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      paddleNumber: 205,
      clerkUserId: "staff-1",
    });
    expect(result.isOk() && result.value).toEqual({
      paddleNumber: 205,
      previousPaddleNumber: null,
    });
    expect(changePaddle).toHaveBeenCalledWith(
      { saleId: "sale-1", registrationId: "reg-1", requestedPaddleNumber: 205 },
      expect.any(Function),
    );
  });

  it("asks for the next number when none is requested", async () => {
    const changePaddle = vi
      .fn()
      .mockResolvedValue({ paddleNumber: 100, outcome: "assigned", previousPaddleNumber: null });
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(registration), changePaddle },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isOk() && result.value).toEqual({
      paddleNumber: 100,
      previousPaddleNumber: null,
    });
    expect(changePaddle).toHaveBeenCalledWith(
      expect.objectContaining({ requestedPaddleNumber: null }),
      expect.any(Function),
    );
  });

  it("refuses a number below the minimum before touching the repository", async () => {
    const changePaddle = vi.fn();
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(registration), changePaddle },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      paddleNumber: 99,
      clerkUserId: "staff-1",
    });
    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      400,
      "invalid_paddle",
    ]);
    expect(changePaddle).not.toHaveBeenCalled();
  });

  it("refuses a number above the maximum with a message that names the range", async () => {
    const changePaddle = vi.fn();
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(registration), changePaddle },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      paddleNumber: 100000,
      clerkUserId: "staff-1",
    });
    expect(
      result.isErr() && [result.error.status, result.error.code, result.error.message],
    ).toEqual([400, "invalid_paddle", "Paddle number must be a whole number from 100 to 99999"]);
    expect(changePaddle).not.toHaveBeenCalled();
  });

  it("answers 409 when every number in the range is used", async () => {
    const service = createPaddleService({
      repo: {
        findRegistrationById: vi.fn().mockResolvedValue(registration),
        changePaddle: vi.fn().mockRejectedValue(new SalePaddleExhaustedError()),
      },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      409,
      "paddle_numbers_exhausted",
    ]);
  });

  it("answers 404 when the registration disappears before the number is given", async () => {
    const service = createPaddleService({
      repo: {
        findRegistrationById: vi.fn().mockResolvedValue(registration),
        changePaddle: vi.fn().mockRejectedValue(new SalePaddleRegistrationNotFoundError()),
      },
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      404,
      "registration_not_found",
    ]);
  });

  it("lets an unexpected failure through instead of calling it a conflict", async () => {
    const service = createPaddleService({
      repo: {
        findRegistrationById: vi.fn().mockResolvedValue(registration),
        changePaddle: vi.fn().mockRejectedValue(new Error("connection lost")),
      },
    });
    await expect(
      service.changePaddle({ saleId: "sale-1", registrationId: "reg-1", clerkUserId: "staff-1" }),
    ).rejects.toThrow("connection lost");
  });
});

describe("PaddleService.changePaddle bid authority", () => {
  const registration = {
    id: "reg-1",
    status: "approved",
    kycStatus: "approved",
    paddleNumber: null,
    preferredPaddleNumber: null,
    userId: "user-1",
    buyerLegalEntityId: "le-1",
  };

  it.each(["viewer", "finance", "consignor"] as const)(
    "refuses a paddle to a %s registered for the organisation",
    async (role) => {
      const changePaddle = vi.fn();
      const service = createPaddleService({
        repo: {
          findRegistrationById: vi.fn().mockResolvedValue(registration),
          changePaddle,
        },
        bidAuthority: fakeBidAuthority(role),
      });
      const result = await service.changePaddle({
        saleId: "sale-1",
        registrationId: "reg-1",
        clerkUserId: "staff-1",
      });
      expect(result.isErr() && result.error.code).toBe("bid_role_not_permitted");
      expect(changePaddle).not.toHaveBeenCalled();
    },
  );

  it("refuses a paddle to a buyer agent without an authorisation for the sale", async () => {
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(registration) },
      bidAuthority: fakeBidAuthority("buyer_agent", [{ saleId: "sale-2", bidLimit: null }]),
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isErr() && result.error.code).toBe("buyer_agent_authorisation_required");
  });

  it.each(["restricted", "under_review", "rejected", "archived"])(
    "refuses a paddle to a %s organisation",
    async (entityStatus) => {
      const changePaddle = vi.fn();
      const service = createPaddleService({
        repo: { findRegistrationById: vi.fn().mockResolvedValue(registration), changePaddle },
        entityStatus,
      });
      const result = await service.changePaddle({
        saleId: "sale-1",
        registrationId: "reg-1",
        clerkUserId: "staff-1",
      });
      expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
        403,
        "entity_not_authorised",
      ]);
      expect(changePaddle).not.toHaveBeenCalled();
    },
  );
});

describe("PaddleService.assertPaddleAllowsBid", () => {
  it("rejects when lot does not belong to sale", async () => {
    const service = createPaddleService({
      lotRepo: {
        findById: vi.fn().mockResolvedValue({ saleId: "other-sale" }),
      },
    });
    const result = await service.assertPaddleAllowsBid({
      saleId: "sale-1",
      paddleNumber: 205,
      lotId: "lot-1",
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error).toBeInstanceOf(BidError);
      expect(result.error.status).toBe(400);
    }
  });

  it("rejects unknown paddle numbers", async () => {
    const service = createPaddleService({
      lotRepo: {
        findById: vi.fn().mockResolvedValue({ saleId: "sale-1" }),
      },
      repo: {
        findBySaleAndPaddle: vi.fn().mockResolvedValue(null),
      },
    });

    const result = await service.assertPaddleAllowsBid({
      saleId: "sale-1",
      paddleNumber: 999,
      lotId: "lot-1",
    });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("paddle_not_found");
    }
  });

  it("resolves bidder identity for checked-in paddle", async () => {
    const service = createPaddleService({
      lotRepo: {
        findById: vi.fn().mockResolvedValue({ saleId: "sale-1" }),
      },
      repo: {
        findBySaleAndPaddle: vi.fn().mockResolvedValue({
          userId: "user-1",
          buyerLegalEntityId: "le-1",
          registrationId: "reg-1",
          kycStatus: "approved",
          checkedInAt: new Date(),
        }),
      },
    });

    const result = await service.assertPaddleAllowsBid({
      saleId: "sale-1",
      paddleNumber: 205,
      lotId: "lot-1",
    });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toEqual({
        userId: "user-1",
        buyerLegalEntityId: "le-1",
        registrationId: "reg-1",
      });
    }
  });
});

describe("PaddleService.changePaddle keeps the check-in state and audits the change", () => {
  const registration = {
    id: "reg-1",
    status: "approved",
    kycStatus: "approved",
    paddleNumber: 120,
    preferredPaddleNumber: 120,
    userId: "user-1",
    buyerLegalEntityId: "le-1",
  };
  const tx = { marker: "tx" };

  /** A repository that runs the in-transaction hook the way the real one does. */
  function changingRepo(written: {
    paddleNumber: number;
    outcome: "kept" | "assigned" | "changed";
    previousPaddleNumber: number | null;
  }) {
    return {
      findRegistrationById: vi.fn().mockResolvedValue(registration),
      changePaddle: vi.fn(async (_input: unknown, onWritten?: (tx: never, w: never) => unknown) => {
        await onWritten?.(tx as never, written as never);
        return written;
      }),
    };
  }

  it("never marks the bidder as arrived: no check-in time is passed to the repository", async () => {
    const repo = changingRepo({ paddleNumber: 121, outcome: "changed", previousPaddleNumber: 120 });
    const service = createPaddleService({ repo });
    await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    const [input] = repo.changePaddle.mock.calls[0] ?? [];
    expect(input).not.toHaveProperty("checkedInAt");
  });

  it("reports the number given up so staff can see it will not be used again", async () => {
    const service = createPaddleService({
      repo: changingRepo({ paddleNumber: 121, outcome: "changed", previousPaddleNumber: 120 }),
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isOk() && result.value).toEqual({
      paddleNumber: 121,
      previousPaddleNumber: 120,
    });
  });

  it("records the change in the transaction that wrote it, with the staff actor and old number", async () => {
    const events = mockEvents();
    const service = createPaddleService({
      repo: changingRepo({ paddleNumber: 121, outcome: "changed", previousPaddleNumber: 120 }),
      events,
    });
    await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(events.withTx).toHaveBeenCalledWith(tx);
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "sale_registration.paddle_assigned",
        aggregateType: "sale_registration",
        aggregateId: "reg-1",
        actorUserId: "staff-1",
        payload: {
          saleId: "sale-1",
          registrationId: "reg-1",
          userId: "user-1",
          buyerLegalEntityId: "le-1",
          paddleNumber: 121,
          previousPaddleNumber: 120,
          trigger: "staff_change",
        },
      }),
    );
  });

  it("records nothing when staff type the number the bidder already holds", async () => {
    const events = mockEvents();
    const service = createPaddleService({
      repo: changingRepo({ paddleNumber: 120, outcome: "kept", previousPaddleNumber: 120 }),
      events,
    });
    const result = await service.changePaddle({
      saleId: "sale-1",
      registrationId: "reg-1",
      paddleNumber: 120,
      clerkUserId: "staff-1",
    });
    expect(result.isOk()).toBe(true);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it("fails the change when its record cannot be written, so a number is never changed unrecorded", async () => {
    const events = mockEvents();
    (events.publish as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("outbox unavailable"));
    const service = createPaddleService({
      repo: changingRepo({ paddleNumber: 121, outcome: "changed", previousPaddleNumber: 120 }),
      events,
    });
    await expect(
      service.changePaddle({ saleId: "sale-1", registrationId: "reg-1", clerkUserId: "staff-1" }),
    ).rejects.toThrow("outbox unavailable");
  });
});

describe("PaddleService.undoCheckIn", () => {
  const tx = { marker: "tx" };
  const registration = { id: "reg-1", paddleNumber: 147 };

  function undoingRepo(undone: boolean) {
    const written = {
      registrationId: "reg-1",
      saleId: "sale-1",
      userId: "user-1",
      buyerLegalEntityId: "le-1",
      paddleNumber: 147,
    };
    return {
      findRegistrationById: vi.fn().mockResolvedValue(registration),
      undoCheckIn: vi.fn(async (_input: unknown, onWritten?: (tx: never, w: never) => unknown) => {
        if (!undone) return null;
        await onWritten?.(tx as never, written as never);
        return written;
      }),
    };
  }

  it("answers 404 for a registration that is not in the sale", async () => {
    const service = createPaddleService({
      repo: { findRegistrationById: vi.fn().mockResolvedValue(null) },
    });
    const result = await service.undoCheckIn({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isErr() && result.error.status).toBe(404);
  });

  it("marks the bidder as not arrived and records who did it, leaving the paddle alone", async () => {
    const events = mockEvents();
    const repo = undoingRepo(true);
    const service = createPaddleService({ repo, events });
    const result = await service.undoCheckIn({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isOk()).toBe(true);
    expect(repo.undoCheckIn).toHaveBeenCalledWith(
      { saleId: "sale-1", registrationId: "reg-1" },
      expect.any(Function),
    );
    expect(events.withTx).toHaveBeenCalledWith(tx);
    expect(events.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "sale_registration.check_in_undone",
        aggregateId: "reg-1",
        actorUserId: "staff-1",
        payload: {
          saleId: "sale-1",
          registrationId: "reg-1",
          userId: "user-1",
          buyerLegalEntityId: "le-1",
          paddleNumber: 147,
        },
      }),
    );
  });

  it("does nothing, and records nothing, for a bidder who has not arrived", async () => {
    const events = mockEvents();
    const service = createPaddleService({ repo: undoingRepo(false), events });
    const result = await service.undoCheckIn({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(result.isOk()).toBe(true);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it("drops the cached roster so the bidder leaves it at once", async () => {
    const cache = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn(),
      del: vi.fn().mockResolvedValue(undefined),
    };
    const service = createPaddleService({ repo: undoingRepo(true), cache });
    await service.undoCheckIn({
      saleId: "sale-1",
      registrationId: "reg-1",
      clerkUserId: "staff-1",
    });
    expect(cache.del).toHaveBeenCalledWith("paddle:roster:sale-1");
  });
});

describe("PaddleService.assertPaddleAllowsBid needs the bidder to be checked in", () => {
  const row = {
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    registrationId: "reg-1",
    kycStatus: "approved",
  };
  const lotRepo = { findById: vi.fn().mockResolvedValue({ saleId: "sale-1" }) };

  it("refuses a registered bidder who has not checked in, with a message for the clerk", async () => {
    const service = createPaddleService({
      lotRepo,
      repo: { findBySaleAndPaddle: vi.fn().mockResolvedValue({ ...row, checkedInAt: null }) },
    });
    const result = await service.assertPaddleAllowsBid({
      saleId: "sale-1",
      paddleNumber: 152,
      lotId: "lot-1",
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.status).toBe(409);
      expect(result.error.code).toBe("paddle_not_checked_in");
      expect(result.error.message).toBe(
        "Paddle 152 isn't checked in to the room. Check them in at the desk first.",
      );
    }
  });

  it("accepts the same bidder once they have checked in", async () => {
    const service = createPaddleService({
      lotRepo,
      repo: {
        findBySaleAndPaddle: vi.fn().mockResolvedValue({ ...row, checkedInAt: new Date() }),
      },
    });
    const result = await service.assertPaddleAllowsBid({
      saleId: "sale-1",
      paddleNumber: 152,
      lotId: "lot-1",
    });
    expect(result.isOk() && result.value).toEqual({
      userId: "user-1",
      buyerLegalEntityId: "le-1",
      registrationId: "reg-1",
    });
  });
});
