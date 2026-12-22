import {
  BuyerDefaultConflictError,
  type BuyerDefaultLotFacts,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { NotificationFactory } from "../notification.factory.js";
import { BuyerDefaultService, type BuyerDefaultServiceDeps } from "./buyer-default.service.js";

const salesManager = {
  userId: "staff-1",
  role: "staff" as const,
  staffRoles: ["sales_manager" as const],
};
const finance = { userId: "staff-2", role: "staff" as const, staffRoles: ["finance" as const] };
const clientServices = {
  userId: "staff-3",
  role: "staff" as const,
  staffRoles: ["client_services" as const],
};

function facts(over: Partial<BuyerDefaultLotFacts> = {}): BuyerDefaultLotFacts {
  return {
    lot: {
      id: "lot-1",
      title: "Harbour at dusk",
      lotNumber: 4,
      status: "ended",
      saleId: "sale-1",
      winnerId: "buyer-1",
      buyerLegalEntityId: "ent-buyer",
      sellerLegalEntityId: "ent-seller",
      hammerPrice: "1000.00",
      wonAt: new Date("2026-11-01T10:00:00Z"),
    },
    payment: {
      id: "pay-1",
      status: "pending",
      stripePaymentIntentId: null,
      moneyReceived: false,
      amount: "1200.00",
      raisedAt: new Date("2026-11-01T10:00:00Z"),
      dueAt: null,
    },
    fulfilmentStatus: "awaiting_payment",
    hasOpenDispute: false,
    bids: [
      { userId: "buyer-1", legalEntityId: "ent-buyer", amount: "1000.00" },
      { userId: "under-1", legalEntityId: "ent-under", amount: "900.00" },
    ],
    ...over,
  };
}

function setup(lotFacts: BuyerDefaultLotFacts | null = facts()) {
  const order: string[] = [];
  const tx = {} as never;
  const deps = {
    reader: { readFacts: vi.fn().mockResolvedValue(lotFacts) },
    repository: {
      record: vi.fn(async () => {
        order.push("void");
        return { id: "def-1", paymentStatusBefore: "pending" };
      }),
      isVoided: vi.fn(),
    },
    transactionRunner: { runInTransaction: vi.fn(async (fn: (t: never) => unknown) => fn(tx)) },
    transitions: { resetLotForInventoryReturn: vi.fn(async () => void order.push("reset")) },
    recorder: {
      recordBuyerDefaulted: vi.fn(async () => void order.push("audit")),
      recordReturnedToInventory: vi.fn(async () => void order.push("returned")),
    },
    suspender: { suspendMany: vi.fn().mockResolvedValue(undefined) },
    dispatcher: { dispatch: vi.fn().mockResolvedValue(undefined) },
    factory: new NotificationFactory(),
    recipients: { listUserIdsForAudience: vi.fn().mockResolvedValue(["seller-user"]) },
    closeCheckout: vi.fn().mockResolvedValue(undefined),
    readIntent: vi.fn().mockResolvedValue({ status: "requires_payment_method", amountReceived: 0 }),
    events: { publish: vi.fn().mockResolvedValue(undefined) },
    jobScheduler: { cancelLotJobs: vi.fn().mockResolvedValue(undefined) },
  };
  const service = new BuyerDefaultService(deps as unknown as BuyerDefaultServiceDeps);
  return { service, deps, order };
}

const input = {
  outcome: "returned_to_inventory" as const,
  reason: "No reply after two weeks",
  restrictBidding: false,
};

describe("BuyerDefaultService permissions and guards", () => {
  it("lets a sales manager and finance record a default, and no one else", async () => {
    expect((await setup().service.record(salesManager, "lot-1", input)).isOk()).toBe(true);
    expect((await setup().service.record(finance, "lot-1", input)).isOk()).toBe(true);
    const denied = await setup().service.record(clientServices, "lot-1", input);
    expect(denied.isErr() && denied.error.status).toBe(403);
  });

  it("requires a reason", async () => {
    const { service, deps } = setup();
    const result = await service.record(salesManager, "lot-1", { ...input, reason: "  " });
    expect(result.isErr()).toBe(true);
    expect(deps.repository.record).not.toHaveBeenCalled();
  });

  it("refuses a lot that is paid, held for checks with money received, or not found", async () => {
    for (const status of ["captured", "requires_manual_review"] as const) {
      const { service, deps } = setup(
        facts({
          payment: {
            id: "p",
            status,
            stripePaymentIntentId: null,
            moneyReceived: true,
            amount: "1",
            raisedAt: new Date(),
            dueAt: null,
          },
        }),
      );
      const result = await service.record(salesManager, "lot-1", input);
      expect(result.isErr() && result.error.status).toBe(409);
      expect(deps.repository.record).not.toHaveBeenCalled();
    }
    const missing = await setup(null).service.record(salesManager, "lot-1", input);
    expect(missing.isErr() && missing.error.status).toBe(404);
  });

  it("records a default on a payment held for checks when no money has been received", async () => {
    const { service, deps } = setup(
      facts({
        payment: {
          id: "pay-held",
          status: "requires_manual_review",
          stripePaymentIntentId: null,
          moneyReceived: false,
          amount: "1200.00",
          raisedAt: new Date(),
          dueAt: null,
        },
      }),
    );
    const result = await service.record(salesManager, "lot-1", input);
    expect(result.isOk()).toBe(true);
    expect(deps.repository.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ paymentId: "pay-held" }),
    );
    expect(deps.recorder.recordBuyerDefaulted).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ paymentId: "pay-held" }),
      salesManager.userId,
    );
    expect(deps.closeCheckout).toHaveBeenCalledWith("pay-held");
  });

  it("reports a conflict when money lands on a held payment before the default is written", async () => {
    const { service, deps } = setup(
      facts({
        payment: {
          id: "pay-held",
          status: "requires_manual_review",
          stripePaymentIntentId: null,
          moneyReceived: false,
          amount: "1200.00",
          raisedAt: new Date(),
          dueAt: null,
        },
      }),
    );
    deps.repository.record.mockRejectedValueOnce(new BuyerDefaultConflictError());
    const result = await service.record(salesManager, "lot-1", input);
    expect(result.isErr() && result.error.status).toBe(409);
    expect(deps.recorder.recordBuyerDefaulted).not.toHaveBeenCalled();
  });

  describe("a payment held for checks that has a PaymentIntent", () => {
    const held = () =>
      facts({
        payment: {
          id: "pay-held",
          status: "requires_manual_review",
          stripePaymentIntentId: "pi_1",
          moneyReceived: false,
          amount: "1200.00",
          raisedAt: new Date(),
          dueAt: null,
        },
      });

    it("cancels it only after Stripe shows no money received", async () => {
      const { service, deps } = setup(held());
      const result = await service.record(salesManager, "lot-1", input);
      expect(result.isOk()).toBe(true);
      expect(deps.readIntent).toHaveBeenCalledWith("pi_1");
    });

    it.each([
      [{ status: "succeeded", amountReceived: 120000 }],
      [{ status: "succeeded", amountReceived: 0 }],
      [{ status: "processing", amountReceived: 0 }],
      [{ status: "requires_capture", amountReceived: 0 }],
      [{ status: "requires_action", amountReceived: 5000 }],
    ])("refuses when Stripe shows %o", async (intent) => {
      const { service, deps } = setup(held());
      deps.readIntent.mockResolvedValueOnce(intent);
      const result = await service.record(salesManager, "lot-1", input);
      expect(result.isErr() && result.error.status).toBe(409);
      expect(deps.repository.record).not.toHaveBeenCalled();
    });

    it("refuses with a clear message when Stripe cannot be reached", async () => {
      const { service, deps } = setup(held());
      deps.readIntent.mockRejectedValueOnce(new Error("network"));
      const result = await service.record(salesManager, "lot-1", input);
      expect(result.isErr() && result.error.message).toContain("could not check with Stripe");
      expect(result.isErr() && result.error.status).toBe(503);
      expect(deps.repository.record).not.toHaveBeenCalled();
    });

    it("refuses when Stripe is not configured", async () => {
      const { service, deps } = setup(held());
      (deps as { readIntent: unknown }).readIntent = null;
      const unconfigured = new BuyerDefaultService(deps as unknown as BuyerDefaultServiceDeps);
      const result = await unconfigured.record(salesManager, "lot-1", input);
      expect(result.isErr() && result.error.status).toBe(503);
      expect(service).toBeDefined();
      expect(deps.repository.record).not.toHaveBeenCalled();
    });

    it("does not ask Stripe about a payment that is not held", async () => {
      const { service, deps } = setup();
      await service.record(salesManager, "lot-1", input);
      expect(deps.readIntent).not.toHaveBeenCalled();
    });

    it("puts the invoice's status before the default in the audit event", async () => {
      const { service, deps } = setup(held());
      deps.repository.record.mockResolvedValueOnce({
        id: "def-1",
        paymentStatusBefore: "requires_manual_review",
      } as never);
      await service.record(salesManager, "lot-1", input);
      expect(deps.recorder.recordBuyerDefaulted).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ paymentStatusBefore: "requires_manual_review" }),
        salesManager.userId,
      );
    });
  });

  describe("the dialog's facts", () => {
    it("says a held payment with no money would be cancelled, from the same facts as the default", async () => {
      const heldPayment = (moneyReceived: boolean) =>
        facts({
          payment: {
            id: "p",
            status: "requires_manual_review",
            stripePaymentIntentId: null,
            moneyReceived,
            amount: "1",
            raisedAt: new Date(),
            dueAt: null,
          },
        });
      const ask = async (f: BuyerDefaultLotFacts) =>
        (await setup(f).service.factsForLot(salesManager, "lot-1")).match(
          (v) => v.cancelsHeldPayment,
          () => null,
        );
      expect(await ask(heldPayment(false))).toBe(true);
      expect(await ask(heldPayment(true))).toBe(false);
      expect(await ask(facts())).toBe(false);
      const denied = await setup().service.factsForLot(clientServices, "lot-1");
      expect(denied.isErr() && denied.error.status).toBe(403);
    });
  });

  it("reports a conflict when the lot or invoice changed in the meantime", async () => {
    const { service, deps } = setup();
    deps.repository.record.mockRejectedValueOnce(new BuyerDefaultConflictError());
    const result = await service.record(salesManager, "lot-1", input);
    expect(result.isErr() && result.error.status).toBe(409);
    expect(deps.dispatcher.dispatch).not.toHaveBeenCalled();
  });
});

describe("BuyerDefaultService void and outcome", () => {
  it("voids the invoice, audits, then returns the lot to inventory in one transaction", async () => {
    const { service, deps, order } = setup();
    const result = await service.record(salesManager, "lot-1", input);
    expect(result._unsafeUnwrap()).toEqual({ id: "def-1", outcome: "returned_to_inventory" });
    expect(order).toEqual(["void", "audit", "reset", "returned"]);
    expect(deps.transactionRunner.runInTransaction).toHaveBeenCalledTimes(1);
    expect(deps.repository.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        paymentId: "pay-1",
        buyerId: "buyer-1",
        reason: "No reply after two weeks",
        actorUserId: "staff-1",
      }),
    );
    expect(deps.closeCheckout).toHaveBeenCalledWith("pay-1");
    expect(deps.jobScheduler.cancelLotJobs).toHaveBeenCalledWith("lot-1");
  });

  it("records an offer to the underbidder without resetting the lot, and tells them", async () => {
    const { service, deps, order } = setup();
    await service.record(salesManager, "lot-1", { ...input, outcome: "offered_to_underbidder" });
    expect(order).toEqual(["void", "audit"]);
    expect(deps.repository.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ outcome: "offered_to_underbidder" }),
    );
    const audiences = deps.dispatcher.dispatch.mock.calls.map((c) => c[1].meta.audience);
    expect(audiences.sort()).toEqual(["buyer", "seller", "underbidder"]);
  });

  it("refuses an offer when nobody else bid", async () => {
    const { service } = setup(
      facts({ bids: [{ userId: "buyer-1", legalEntityId: "ent-buyer", amount: "1000.00" }] }),
    );
    const result = await service.record(salesManager, "lot-1", {
      ...input,
      outcome: "offered_to_underbidder",
    });
    expect(result.isErr() && result.error.code).toBe("no_underbidder");
  });

  it("works for a lot with no invoice yet", async () => {
    const { service, deps } = setup(facts({ payment: null, fulfilmentStatus: null }));
    expect((await service.record(salesManager, "lot-1", input)).isOk()).toBe(true);
    expect(deps.closeCheckout).not.toHaveBeenCalled();
  });
});

describe("BuyerDefaultService notices and restriction", () => {
  it("tells the buyer and the seller, with the same words as the email", async () => {
    const { service, deps } = setup();
    await service.record(salesManager, "lot-1", input);
    const sent = deps.dispatcher.dispatch.mock.calls.map(([userId, payload]) => [
      userId,
      payload.title,
    ]);
    expect(sent).toEqual([
      ["buyer-1", "Your purchase was cancelled: Harbour at dusk"],
      ["seller-user", "The buyer did not pay: Harbour at dusk"],
    ]);
  });

  it("restricts bidding only when asked", async () => {
    const without = setup();
    await without.service.record(salesManager, "lot-1", input);
    expect(without.deps.suspender.suspendMany).not.toHaveBeenCalled();

    const withIt = setup();
    await withIt.service.record(salesManager, "lot-1", { ...input, restrictBidding: true });
    expect(withIt.deps.suspender.suspendMany).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["buyer-1"], actorUserId: "staff-1" }),
    );
  });

  it("keeps the void when a notice cannot be sent", async () => {
    const { service, deps } = setup();
    deps.dispatcher.dispatch.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await service.record(salesManager, "lot-1", input)).isOk()).toBe(true);
  });
});
