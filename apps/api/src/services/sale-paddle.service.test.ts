import type {
  AutomaticPaddleOutcome,
  AutomaticPaddleWrittenHook,
  SalePaddleStanding,
} from "@auction/persistence/interfaces";
import type { SaleDeliveryMode } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { IDomainEventSink } from "./domain-event-sink.js";
import {
  SalePaddleEnsureError,
  SalePaddleService,
  createSalePaddleFailureReporter,
} from "./sale-paddle.service.js";

const BIDDER = { userId: "u1", buyerLegalEntityId: "le1", lotId: "lot-1" };

function standing(over: Partial<SalePaddleStanding> = {}): SalePaddleStanding {
  return {
    saleId: "sale-1",
    saleStatus: "active",
    deliveryMode: "online",
    memberRole: "owner",
    registration: null,
    ...over,
  };
}

function setup(
  found: SalePaddleStanding | null,
  written?: AutomaticPaddleOutcome,
  extras: {
    channels?: { getSaleOwnership: ReturnType<typeof vi.fn> };
    refresh?: { historyChanged: ReturnType<typeof vi.fn> };
  } = {},
) {
  const published: unknown[] = [];
  const sink = {
    publish: vi.fn(async (event: unknown) => {
      published.push(event);
    }),
    withTx: vi.fn(() => sink),
  } as unknown as IDomainEventSink;
  const find = vi.fn().mockResolvedValue(found);
  const ensure = vi.fn(
    async (
      input: { saleId: string; userId: string; buyerLegalEntityId: string },
      _options: unknown,
      onWritten?: AutomaticPaddleWrittenHook,
    ): Promise<AutomaticPaddleOutcome> => {
      const outcome = written ?? {
        outcome: "assigned" as const,
        ...input,
        registrationId: "reg-1",
        paddleNumber: 147,
        registrationCreated: true,
      };
      if (outcome.outcome === "assigned") await onWritten?.({} as never, outcome);
      return outcome;
    },
  );
  const service = new SalePaddleService(
    { find },
    { ensure },
    sink,
    { lockTimeoutMs: 123, statementTimeoutMs: 456 },
    (extras.channels as never) ?? null,
    (extras.refresh as never) ?? null,
  );
  return { service, find, ensure, published, sink };
}

describe("SalePaddleService.ensureSalePaddle", () => {
  it("gives a private collector an automatic paddle at their first commitment, and records it", async () => {
    const { service, ensure, published, sink } = setup(standing());

    const result = await service.ensureSalePaddle(BIDDER);

    expect(result).toMatchObject({ status: "assigned", paddleNumber: 147 });
    expect(ensure).toHaveBeenCalledWith(
      { saleId: "sale-1", userId: "u1", buyerLegalEntityId: "le1" },
      { lockTimeoutMs: 123, statementTimeoutMs: 456 },
      expect.any(Function),
    );
    expect(sink.withTx).toHaveBeenCalledOnce();
    expect(published).toEqual([
      expect.objectContaining({
        eventType: "sale_registration.paddle_assigned",
        aggregateId: "reg-1",
        actorUserId: null,
        payload: expect.objectContaining({
          paddleNumber: 147,
          previousPaddleNumber: null,
          trigger: "automatic",
          saleId: "sale-1",
        }),
      }),
    ]);
  });

  it("publishes no registration decision: nobody decided anything", async () => {
    const { service, published } = setup(standing());
    await service.ensureSalePaddle(BIDDER);
    expect(JSON.stringify(published)).not.toContain("sale_registration.decided");
  });

  it("finds the sale from the lot when the bid names none, and from the sale when it does", async () => {
    const { service, find } = setup(standing());
    await service.ensureSalePaddle(BIDDER);
    await service.ensureSalePaddle({ ...BIDDER, saleId: "sale-7" });

    expect(find).toHaveBeenNthCalledWith(1, { lotId: "lot-1" }, expect.anything());
    expect(find).toHaveBeenNthCalledWith(2, { saleId: "sale-7" }, expect.anything());
  });

  describe("never where registration is required", () => {
    it("leaves a buyer agent alone in a sale with web bidding", async () => {
      const { service, ensure } = setup(standing({ memberRole: "buyer_agent" }));
      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "registration_required",
      });
      expect(ensure).not.toHaveBeenCalled();
    });

    it.each(["onsite"] as SaleDeliveryMode[])(
      "makes nothing in a %s sale, where every bidder registers",
      async (deliveryMode) => {
        const { service, ensure } = setup(standing({ deliveryMode }));
        expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
          status: "skipped",
          reason: "no_web_bidding",
        });
        expect(ensure).not.toHaveBeenCalled();
      },
    );

    it.each(["owner", "admin"] as const)("gives a %s a paddle in a hybrid sale", async (role) => {
      const { service, ensure } = setup(standing({ deliveryMode: "hybrid", memberRole: role }));
      expect((await service.ensureSalePaddle(BIDDER)).status).toBe("assigned");
      expect(ensure).toHaveBeenCalledOnce();
    });
  });

  describe("only for an open sale and an active member", () => {
    it.each(["draft", "ended", "cancelled"])("skips a %s sale", async (saleStatus) => {
      const { service, ensure } = setup(standing({ saleStatus }));
      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "sale_not_open",
      });
      expect(ensure).not.toHaveBeenCalled();
    });

    it("skips someone who is not an active member of the buying entity", async () => {
      const { service, ensure } = setup(standing({ memberRole: null }));
      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "not_a_member",
      });
      expect(ensure).not.toHaveBeenCalled();
    });

    it("skips an unknown sale or lot, and a call that names neither", async () => {
      const { service, ensure } = setup(null);
      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "sale_not_found",
      });
      expect(
        await service.ensureSalePaddle({ userId: "u1", buyerLegalEntityId: "le1" }),
      ).toMatchObject({
        status: "skipped",
        reason: "sale_not_found",
      });
      expect(ensure).not.toHaveBeenCalled();
    });
  });

  describe("an existing registration", () => {
    it("costs one read and no write once the bidder holds a paddle", async () => {
      const { service, find, ensure } = setup(
        standing({ registration: { status: "approved", origin: "automatic", paddleNumber: 147 } }),
      );
      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "already_assigned",
      });
      expect(find).toHaveBeenCalledOnce();
      expect(ensure).not.toHaveBeenCalled();
    });

    it("gives a paddle to an automatic row that has none", async () => {
      const { service, ensure } = setup(
        standing({ registration: { status: "approved", origin: "automatic", paddleNumber: null } }),
      );
      expect((await service.ensureSalePaddle(BIDDER)).status).toBe("assigned");
      expect(ensure).toHaveBeenCalledOnce();
    });

    it.each(["pending", "rejected", "withdrawn"] as const)(
      "never overrides a %s registration",
      async (status) => {
        const { service, ensure } = setup(
          standing({ registration: { status, origin: "requested", paddleNumber: null } }),
        );
        expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
          status: "skipped",
          reason: "registration_decided",
        });
        expect(ensure).not.toHaveBeenCalled();
      },
    );

    it("leaves a row staff approved or the desk made as it is", async () => {
      for (const origin of ["requested", "desk"] as const) {
        const { service, ensure } = setup(
          standing({ registration: { status: "approved", origin, paddleNumber: null } }),
        );
        expect((await service.ensureSalePaddle(BIDDER)).status).toBe("skipped");
        expect(ensure).not.toHaveBeenCalled();
      }
    });
  });

  describe("without waiting", () => {
    it("skips, counting it, when the sale's paddle lock is busy: the next bid gives the paddle", async () => {
      const { service, published } = setup(standing(), { outcome: "skipped", reason: "sale_busy" });

      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "sale_busy",
      });
      expect(published).toEqual([]);
    });
  });

  describe("a sale run on ATG", () => {
    it("is never given automatic paddles", async () => {
      const channels = {
        getSaleOwnership: vi.fn().mockResolvedValue({ sellingPlatform: "atg" }),
      };
      const { service, ensure } = setup(standing(), undefined, { channels });

      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "skipped",
        reason: "atg_sale",
      });
      expect(ensure).not.toHaveBeenCalled();
    });

    it("does not ask who runs the sale for a bidder who already holds a paddle", async () => {
      const channels = { getSaleOwnership: vi.fn() };
      const { service } = setup(
        standing({ registration: { status: "approved", origin: "automatic", paddleNumber: 147 } }),
        undefined,
        { channels },
      );

      await service.ensureSalePaddle(BIDDER);

      expect(channels.getSaleOwnership).not.toHaveBeenCalled();
    });

    it("gives paddles when LAX sells the sale", async () => {
      const channels = { getSaleOwnership: vi.fn().mockResolvedValue({ sellingPlatform: "lax" }) };
      const { service } = setup(standing(), undefined, { channels });

      expect((await service.ensureSalePaddle(BIDDER)).status).toBe("assigned");
    });
  });

  describe("telling open lot pages", () => {
    it("announces the lot's history changed once a paddle is given on it", async () => {
      const refresh = { historyChanged: vi.fn().mockResolvedValue(undefined) };
      const { service } = setup(standing(), undefined, { refresh });

      await service.ensureSalePaddle(BIDDER);

      expect(refresh.historyChanged).toHaveBeenCalledExactlyOnceWith("lot-1");
    });

    it("says nothing when no paddle was given, or the commitment named no lot", async () => {
      const refresh = { historyChanged: vi.fn() };
      const busy = setup(standing(), { outcome: "skipped", reason: "sale_busy" }, { refresh });
      await busy.service.ensureSalePaddle(BIDDER);
      const noLot = setup(standing(), undefined, { refresh });
      await noLot.service.ensureSalePaddle({
        userId: "u1",
        buyerLegalEntityId: "le1",
        saleId: "s",
      });

      expect(refresh.historyChanged).not.toHaveBeenCalled();
    });

    it("still counts the paddle as given when the announcement fails", async () => {
      const refresh = { historyChanged: vi.fn().mockRejectedValue(new Error("redis down")) };
      const { service } = setup(standing(), undefined, { refresh });

      expect(await service.ensureSalePaddle(BIDDER)).toMatchObject({
        status: "assigned",
        paddleNumber: 147,
      });
    });
  });

  it("names the sale on a failure, and keeps the cause", async () => {
    const { service, ensure } = setup(standing());
    const cause = new Error("lock timeout");
    ensure.mockRejectedValueOnce(cause);

    const failure = await service.ensureSalePaddle(BIDDER).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SalePaddleEnsureError);
    expect((failure as SalePaddleEnsureError).saleId).toBe("sale-1");
    expect((failure as SalePaddleEnsureError).cause).toBe(cause);
  });
});

describe("createSalePaddleFailureReporter", () => {
  function reporter() {
    const log = { error: vi.fn() };
    const captureMessage = vi.fn();
    return {
      log,
      captureMessage,
      report: createSalePaddleFailureReporter({ log, captureMessage }),
    };
  }

  it("groups failures into one Sentry issue per sale", () => {
    const { report, captureMessage, log } = reporter();
    const input = { userId: "u1", buyerLegalEntityId: "le1", lotId: "lot-1" };

    report.failed({
      input,
      error: new SalePaddleEnsureError("sale-1", { cause: new Error("x") }),
    });

    expect(log.error).toHaveBeenCalledOnce();
    expect(captureMessage).toHaveBeenCalledWith(
      "sale_paddle.ensure_failed",
      expect.objectContaining({
        level: "error",
        fingerprint: ["sale_paddle.ensure_failed", "sale-1"],
        tags: { alert: "sale_paddle.ensure_failed" },
      }),
    );
  });

  it("counts a dropped attempt without raising an issue", () => {
    const { report, captureMessage, log } = reporter();

    report.dropped({ userId: "u1", buyerLegalEntityId: "le1", lotId: "lot-1" });

    expect(captureMessage).not.toHaveBeenCalled();
    expect(log.error).not.toHaveBeenCalled();
  });

  it("falls back to the lot when a failure knows no sale, and logs no bidder identity", () => {
    const { report, captureMessage, log } = reporter();

    report.failed({
      input: { userId: "u1", buyerLegalEntityId: "le1", lotId: "lot-1" },
      error: new Error("connection reset"),
    });

    expect(captureMessage.mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ["sale_paddle.ensure_failed", "lot:lot-1"],
    });
    expect(JSON.stringify(log.error.mock.calls)).not.toContain("u1");
  });
});
