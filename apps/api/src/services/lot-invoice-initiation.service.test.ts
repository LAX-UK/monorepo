import type {
  IBidCeilingReader,
  IInvoiceRefusalRecorder,
  ILegalEntityRepository,
} from "@auction/persistence/interfaces";
import type { IPaymentWriteRepository, PaymentRecord } from "@auction/persistence/interfaces";
import type { ILotRepository, IUserRepository } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { inMemoryInvoiceRaiser } from "../testing/in-memory-bid-invoices.js";
import { sellerTermsForTests } from "../testing/seller-terms.js";
import type { ISettlementCompliancePolicy } from "./aml/settlement-compliance.policy.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { IInvoiceAccountingProvider } from "./interfaces/invoice-accounting.js";
import type { INotificationOutboxService } from "./interfaces/notification-outbox.js";
import { LotInvoiceInitiationService } from "./lot-invoice-initiation.service.js";
import { NotificationFactory } from "./notification.factory.js";
import { PaymentTierPolicy, parsePaymentTierLimits } from "./payment/payment-tier.policy.js";

const tierPolicy = new PaymentTierPolicy(
  parsePaymentTierLimits({
    STRIPE_CARD_CHECKOUT_MAX: 100_000,
    STRIPE_MANUAL_REVIEW_MIN: 500_000,
    STRIPE_ABSOLUTE_MAX: 999_999.99,
  }),
);

const baseLot: Lot = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Blue Vase",
  status: "ended",
  winnerId: "buyer-1",
  buyerLegalEntityId: "00000000-0000-4000-8000-000000000010",
  sellerLegalEntityId: "00000000-0000-4000-8000-000000000020",
  saleId: "00000000-0000-4000-8000-000000000030",
  currentPrice: "1000.00",
  buyerPremiumRate: "0.25",
} as Lot;

function buildService(
  overrides: {
    lots?: Partial<ILotRepository>;
    payments?: Partial<IPaymentWriteRepository>;
    settlement?: Partial<ISettlementCompliancePolicy>;
    legalEntities?: Partial<ILegalEntityRepository>;
    outbox?: Partial<INotificationOutboxService>;
    accounting?: Partial<IInvoiceAccountingProvider>;
    domainEvents?: Partial<IDomainEventSink>;
    log?: { warn: ReturnType<typeof vi.fn> };
    metrics?: { record: ReturnType<typeof vi.fn> };
    ceilings?: Partial<IBidCeilingReader> | null;
    refusals?: Partial<IInvoiceRefusalRecorder>;
  } = {},
) {
  const stageDispatch = vi.fn().mockResolvedValue(undefined);
  const publish = vi.fn().mockResolvedValue(undefined);
  const ensureInvoiceForPayment = vi.fn().mockResolvedValue({ ok: true });

  const payments = {
    findOpenByLotAndBuyerAccount: vi.fn().mockResolvedValue(null),
    findRefundedByLotAndBuyerAccount: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({
      id: "pay-new",
      lotId: baseLot.id,
      amount: "1250.00",
      createdAt: new Date("2026-06-26T12:00:00.000Z"),
    } as PaymentRecord),
    ...overrides.payments,
  } as unknown as IPaymentWriteRepository;
  const { raiser } = inMemoryInvoiceRaiser(
    (row) => payments.create(row),
    { findById: vi.fn().mockResolvedValue({ id: baseLot.saleId, buyerPremiumTiers: null }) },
    () => new Date("2026-06-26T12:00:00.000Z"),
  );

  const service = new LotInvoiceInitiationService(
    {
      findById: vi.fn().mockResolvedValue(baseLot),
      ...overrides.lots,
    } as unknown as ILotRepository,
    raiser,
    payments,
    {
      evaluate: vi.fn().mockResolvedValue({ hold: false, reason: null }),
      ...overrides.settlement,
    } as unknown as ISettlementCompliancePolicy,
    tierPolicy,
    sellerTermsForTests({ platformFee: "62.50" }),
    {
      isConfigured: vi.fn().mockReturnValue(true),
      ensureInvoiceForPayment,
      ...overrides.accounting,
    } as unknown as IInvoiceAccountingProvider,
    {
      stageDispatch: overrides.outbox?.stageDispatch ?? stageDispatch,
    } as unknown as INotificationOutboxService,
    new NotificationFactory(),
    {
      publish: overrides.domainEvents?.publish ?? publish,
      withTx: vi.fn().mockReturnValue({ publish: overrides.domainEvents?.publish ?? publish }),
    } as IDomainEventSink,
    {
      ensureAwaitingPayment: vi.fn().mockResolvedValue(undefined),
      onPaymentCaptured: vi.fn().mockResolvedValue(undefined),
    },
    {
      findById: vi
        .fn()
        .mockResolvedValue({ id: "00000000-0000-4000-8000-000000000020", status: "active" }),
      ...overrides.legalEntities,
    } as unknown as ILegalEntityRepository,
    {
      findById: vi
        .fn()
        .mockResolvedValue({ id: "buyer-1", email: "buyer@example.com", name: "Buyer" }),
    } as unknown as IUserRepository,
    { forInvoice: async ({ winnerUserId }) => [winnerUserId] },
    overrides.metrics,
    overrides.log,
    undefined,
    overrides.ceilings === null
      ? null
      : ({
          forLot: vi.fn().mockResolvedValue("100000000.00"),
          ...overrides.ceilings,
        } as unknown as IBidCeilingReader),
    {
      recordAboveCeiling: vi.fn().mockResolvedValue(true),
      ...overrides.refusals,
    } as IInvoiceRefusalRecorder,
  );

  return {
    service,
    stageDispatch: overrides.outbox?.stageDispatch ?? stageDispatch,
    publish: overrides.domainEvents?.publish ?? publish,
    ensureInvoiceForPayment,
  };
}

describe("LotInvoiceInitiationService.ensureForLot", () => {
  it("no-ops when an open payment already exists", async () => {
    const { service } = buildService({
      payments: {
        findOpenByLotAndBuyerAccount: vi.fn().mockResolvedValue({ id: "pay-existing" }),
      },
    });
    const result = await service.ensureForLot(baseLot.id);
    expect(result).toEqual({
      created: false,
      reason: "payment_already_exists",
      paymentId: "pay-existing",
      lotId: baseLot.id,
    });
  });

  it("no-ops when lot has no winner", async () => {
    const { service } = buildService({
      lots: {
        findById: vi.fn().mockResolvedValue({ ...baseLot, winnerId: null }),
      },
    });
    const result = await service.ensureForLot(baseLot.id);
    expect(result).toEqual({ created: false, reason: "no_winner", lotId: baseLot.id });
  });

  it("creates pending payment, stages payment_due with dueDate, and calls Xero", async () => {
    const { service, stageDispatch, publish, ensureInvoiceForPayment } = buildService();
    const result = await service.ensureForLot(baseLot.id);
    expect(result.created).toBe(true);
    expect(result.paymentId).toBe("pay-new");
    expect(stageDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "buyer-1",
        idempotencyKey: "payment_due:pay-new",
        payload: expect.objectContaining({
          type: "payment_due",
          meta: expect.objectContaining({
            dueDate: expect.stringMatching(/2026/),
            amount: "1250.00",
          }),
        }),
      }),
    );
    expect(publish).not.toHaveBeenCalled();
    expect(ensureInvoiceForPayment).toHaveBeenCalled();
  });

  it("creates requires_manual_review and publishes event without payment_due", async () => {
    const { service, stageDispatch, publish } = buildService({
      settlement: {
        evaluate: vi.fn().mockResolvedValue({ hold: true, reason: "aml_hold" }),
      },
    });
    const result = await service.ensureForLot(baseLot.id);
    expect(result.created).toBe(true);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "payment.requires_manual_review" }),
    );
    expect(stageDispatch).not.toHaveBeenCalled();
  });

  it("returns created:false on open-payment unique violation race", async () => {
    const { service } = buildService({
      payments: {
        create: vi.fn().mockRejectedValue({
          code: "23505",
          message: 'duplicate key value violates unique constraint "payment_lot_buyer_open_unique"',
        }),
        findOpenByLotAndBuyerAccount: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: "pay-raced" }),
      },
    });
    const result = await service.ensureForLot(baseLot.id);
    expect(result).toEqual({
      created: false,
      reason: "payment_already_exists",
      lotId: baseLot.id,
      paymentId: "pay-raced",
    });
  });

  describe("a total above the online payment limit", () => {
    const overLimitLot = { ...baseLot, currentPrice: "1000000.00" } as Lot;

    it("is still invoiced and held for finance through the review event", async () => {
      const create = vi.fn().mockResolvedValue({
        id: "pay-big",
        lotId: baseLot.id,
        amount: "1250000.00",
        createdAt: new Date("2026-06-26T12:00:00.000Z"),
      } as PaymentRecord);
      const { service, stageDispatch, publish } = buildService({
        lots: { findById: vi.fn().mockResolvedValue(overLimitLot) },
        payments: { create },
      });

      const result = await service.ensureForLot(baseLot.id);

      expect(result).toEqual({ created: true, paymentId: "pay-big", lotId: baseLot.id });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ status: "requires_manual_review" }),
      );
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "payment.requires_manual_review",
          payload: expect.objectContaining({ paymentId: "pay-big", reason: "high_value" }),
        }),
      );
      // No card checkout is opened for it, so no "pay now" notice goes out.
      expect(stageDispatch).not.toHaveBeenCalled();
    });
  });

  it("reports an invoice a person must fix, once a day per lot", async () => {
    const log = { warn: vi.fn() };
    const { service } = buildService({
      lots: {
        findById: vi.fn().mockResolvedValue({ ...baseLot, sellerLegalEntityId: null }),
      },
      log,
    });

    const result = await service.ensureForLot(baseLot.id);
    await service.ensureForLot(baseLot.id);

    expect(result).toEqual({
      created: false,
      reason: "missing_seller_legal_entity",
      lotId: baseLot.id,
    });
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(
      { lotId: baseLot.id, reason: "missing_seller_legal_entity" },
      "invoice_not_raised",
    );
  });

  describe("bid ceiling backstop", () => {
    const lotAt = (currentPrice: string) => ({
      findById: vi.fn().mockResolvedValue({ ...baseLot, currentPrice }),
    });

    it("holds back a hammer above the ceiling for staff, and records it", async () => {
      const recordAboveCeiling = vi.fn().mockResolvedValue(true);
      const create = vi.fn();
      const metrics = { record: vi.fn() };
      const log = { warn: vi.fn() };
      const { service } = buildService({
        lots: lotAt("100000000.01"),
        payments: { create },
        refusals: { recordAboveCeiling },
        metrics,
        log,
      });

      const result = await service.ensureForLot(baseLot.id);

      expect(result).toEqual({
        created: false,
        reason: "hammer_above_bid_ceiling",
        lotId: baseLot.id,
      });
      expect(create).not.toHaveBeenCalled();
      expect(recordAboveCeiling).toHaveBeenCalledWith({
        lotId: baseLot.id,
        hammer: "100000000.01",
        ceiling: "100000000.00",
        buyerLegalEntityId: baseLot.buyerLegalEntityId,
      });
      expect(metrics.record).toHaveBeenCalledWith("invoice_not_raised_hammer_above_bid_ceiling");
      expect(log.warn).toHaveBeenCalledWith(
        { lotId: baseLot.id, reason: "hammer_above_bid_ceiling" },
        "invoice_not_raised",
      );
    });

    it("invoices a hammer exactly at the ceiling", async () => {
      const recordAboveCeiling = vi.fn();
      const { service } = buildService({
        lots: lotAt("100000000.00"),
        refusals: { recordAboveCeiling },
        // The total with premium is above the ceiling; only the hammer is compared.
        payments: {
          create: vi.fn().mockResolvedValue({
            id: "pay-new",
            lotId: baseLot.id,
            amount: "125000000.00",
            createdAt: new Date("2026-06-26T12:00:00.000Z"),
          } as PaymentRecord),
        },
      });
      const result = await service.ensureForLot(baseLot.id);
      expect(result.created).toBe(true);
      expect(recordAboveCeiling).not.toHaveBeenCalled();
    });

    it("invoices a hammer below the ceiling", async () => {
      const recordAboveCeiling = vi.fn();
      const { service } = buildService({ refusals: { recordAboveCeiling } });
      expect((await service.ensureForLot(baseLot.id)).created).toBe(true);
      expect(recordAboveCeiling).not.toHaveBeenCalled();
    });

    it("invoices a hammer above the platform default when an override raises the ceiling", async () => {
      const recordAboveCeiling = vi.fn();
      const { service } = buildService({
        lots: lotAt("150000000.00"),
        ceilings: { forLot: vi.fn().mockResolvedValue("200000000.00") },
        refusals: { recordAboveCeiling },
      });
      expect((await service.ensureForLot(baseLot.id)).created).toBe(true);
      expect(recordAboveCeiling).not.toHaveBeenCalled();
    });

    it("falls back to the built-in default when no ceiling can be read", async () => {
      const recordAboveCeiling = vi.fn().mockResolvedValue(true);
      const { service } = buildService({
        lots: lotAt("100000000.01"),
        ceilings: { forLot: vi.fn().mockResolvedValue(null) },
        refusals: { recordAboveCeiling },
      });
      const result = await service.ensureForLot(baseLot.id);
      expect(result.reason).toBe("hammer_above_bid_ceiling");
      expect(recordAboveCeiling).toHaveBeenCalledWith(
        expect.objectContaining({ ceiling: "100000000.00" }),
      );
    });

    it("asks the recorder on every run, which writes one event between them", async () => {
      const seen = new Set<string>();
      const written: string[] = [];
      const recordAboveCeiling = vi.fn(
        async (input: { lotId: string; hammer: string; ceiling: string }) => {
          const key = `${input.lotId}:${input.hammer}:${input.ceiling}`;
          if (seen.has(key)) return false;
          seen.add(key);
          written.push(key);
          return true;
        },
      );
      const { service, publish } = buildService({
        lots: lotAt("100000000.01"),
        refusals: { recordAboveCeiling },
      });
      await service.ensureForLot(baseLot.id);
      await service.ensureForLot(baseLot.id);
      await service.ensureForLot(baseLot.id);
      expect(recordAboveCeiling).toHaveBeenCalledTimes(3);
      expect(written).toHaveLength(1);
      // The refusal never goes through the payment event path.
      expect(publish).not.toHaveBeenCalled();
    });

    it("does not look at the ceiling when an invoice already stands", async () => {
      const forLot = vi.fn();
      const { service } = buildService({
        lots: lotAt("100000000.01"),
        payments: {
          findOpenByLotAndBuyerAccount: vi.fn().mockResolvedValue({ id: "pay-existing" }),
        },
        ceilings: { forLot },
      });
      const result = await service.ensureForLot(baseLot.id);
      expect(result.reason).toBe("payment_already_exists");
      expect(forLot).not.toHaveBeenCalled();
    });
  });
});
