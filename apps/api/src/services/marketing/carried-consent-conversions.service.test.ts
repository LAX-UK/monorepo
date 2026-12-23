import type { Database } from "@auction/db";
import type {
  IMarketingConsentRecordRepository,
  MarketingConsentRecord,
} from "@auction/persistence/interfaces";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventMarketingConsentGate } from "../../infrastructure/header-marketing-consent.gate.js";
import { createBaseLogger } from "../../lib/logger.js";
import { recordMarketingCarriedConversionOutcome } from "../../lib/marketing-carried-conversion-metrics.js";
import type { IMarketingEventService } from "../interfaces/marketing-event-service.js";
import { MarketingEventService } from "../marketing-event.service.js";
import {
  CarriedConsentConversions,
  DisabledServerConversions,
  serverConversionsForMode,
} from "./carried-consent-conversions.service.js";

vi.mock("../../lib/marketing-carried-conversion-metrics.js", () => ({
  recordMarketingCarriedConversionOutcome: vi.fn(),
}));

const NOW = new Date("2026-12-23T10:00:00Z");
/** What the conversion works in: a savepoint opened on the caller's transaction. */
const savepoint = { savepoint: true } as unknown as Database;
const transaction = vi.fn(async (work: (sp: Database) => Promise<unknown>) => work(savepoint));
const tx = { transaction } as unknown as Database;
const DAY = 24 * 60 * 60 * 1000;

const facts = {
  paymentId: "pay-1",
  paymentGroupId: null,
  lotId: "lot-1",
  valueMinor: 12345,
  currency: "GBP",
};

function record(over: Partial<MarketingConsentRecord> = {}): MarketingConsentRecord {
  return {
    id: "rec-1",
    subjectId: "user-7",
    action: { kind: "payment", id: "pay-1" },
    consentVersion: 1,
    consentChosenAt: new Date(NOW.getTime() - DAY),
    marketingOffered: true,
    fbp: "fb.1.1.2",
    fbc: "fb.1.1.abc",
    capturedAt: new Date(NOW.getTime() - DAY),
    revokedAt: null,
    revokedReason: null,
    usedAt: null,
    ...over,
  };
}

function setup(stored: Record<string, MarketingConsentRecord | undefined> = {}) {
  const records = {
    findByActionForUpdate: vi.fn(
      async (a: { kind: string; id: string }) => stored[`${a.kind}:${a.id}`] ?? null,
    ),
    markUsed: vi.fn().mockResolvedValue(true),
  };
  const events = {
    stage: vi.fn().mockResolvedValue(true),
    emit: vi.fn(),
    enqueue: vi.fn().mockResolvedValue(undefined),
  } satisfies IMarketingEventService;
  const recordsIn = vi.fn(
    (_tx: Database) => records as unknown as IMarketingConsentRecordRepository,
  );
  const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
  const debug = vi.spyOn(log, "debug");
  vi.spyOn(log, "warn").mockImplementation(() => undefined);
  const service = new CarriedConsentConversions(recordsIn, events, log);
  return { service, records, events, recordsIn, debug, log };
}

beforeEach(() => {
  transaction.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.mocked(recordMarketingCarriedConversionOutcome).mockClear();
});
afterEach(() => vi.useRealTimers());

describe("CarriedConsentConversions.purchaseCaptured", () => {
  it("stages a Purchase with the carried consent in the transaction, marks the record used and enqueues after the commit", async () => {
    const { service, events, records, recordsIn } = setup({ "payment:pay-1": record() });

    const afterCommit = await service.purchaseCaptured(facts, tx);

    expect(transaction).toHaveBeenCalledOnce();
    expect(recordsIn).toHaveBeenCalledWith(savepoint);
    const expected = {
      name: "Purchase",
      eventId: "payment_captured_pay-1",
      eventTime: Math.floor(NOW.getTime() / 1000),
      actionSource: "system_generated",
      userIdOrAnon: { kind: "user", userId: "user-7" },
      consent: {
        marketing: true,
        analytics: false,
        basis: "consent",
        source: "carried",
        capturedAt: Math.floor((NOW.getTime() - DAY) / 1000),
      },
      clickIds: { fbp: "fb.1.1.2", fbc: "fb.1.1.abc" },
      customData: { lotId: "lot-1", paymentId: "pay-1", valueMinor: 12345, currencyCode: "GBP" },
    };
    expect(events.stage).toHaveBeenCalledExactlyOnceWith(expected, savepoint);
    expect(records.markUsed).toHaveBeenCalledWith({ kind: "payment", id: "pay-1" });
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith("Purchase", "staged");

    // Nothing is queued until the caller's transaction has committed.
    expect(events.enqueue).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(events.enqueue).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it("leaves clickIds off the event when the record has neither", async () => {
    const { service, events } = setup({ "payment:pay-1": record({ fbp: null, fbc: null }) });
    await service.purchaseCaptured(facts, tx);
    expect(events.stage.mock.calls[0]?.[0]).not.toHaveProperty("clickIds");
  });

  it("carries a single click id when only one was sent", async () => {
    const { service, events } = setup({ "payment:pay-1": record({ fbc: null }) });
    await service.purchaseCaptured(facts, tx);
    expect(events.stage.mock.calls[0]?.[0]).toMatchObject({ clickIds: { fbp: "fb.1.1.2" } });
  });

  it("uses the payment group's record when the payment has none, as the person who started the group", async () => {
    const { service, events, records } = setup({
      "payment_group:grp-1": record({
        subjectId: "member-3",
        action: { kind: "payment_group", id: "grp-1" },
      }),
    });
    await service.purchaseCaptured({ ...facts, paymentGroupId: "grp-1" }, tx);
    expect(events.stage.mock.calls[0]?.[0]).toMatchObject({
      eventId: "payment_captured_pay-1",
      userIdOrAnon: { kind: "user", userId: "member-3" },
    });
    expect(records.markUsed).toHaveBeenCalledWith({ kind: "payment_group", id: "grp-1" });
  });

  it("never reads a private sale payment's record: those payments settle elsewhere", async () => {
    const { service, events, records } = setup({
      "private_sale_payment:pay-1": record({
        action: { kind: "private_sale_payment", id: "pay-1" },
      }),
    });
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(records.findByActionForUpdate).not.toHaveBeenCalledWith({
      kind: "private_sale_payment",
      id: "pay-1",
    });
  });

  it("prefers the payment's own record over its group's", async () => {
    const { service, records } = setup({
      "payment:pay-1": record(),
      "payment_group:grp-1": record({ action: { kind: "payment_group", id: "grp-1" } }),
    });
    await service.purchaseCaptured({ ...facts, paymentGroupId: "grp-1" }, tx);
    expect(records.markUsed).toHaveBeenCalledWith({ kind: "payment", id: "pay-1" });
  });

  it("stops and counts no_record when nobody recorded a choice", async () => {
    const { service, events, records } = setup();
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(records.markUsed).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "no_record",
    );
  });

  it("stops and counts revoked, and does not fall back to the group's record", async () => {
    const { service, events } = setup({
      "payment:pay-1": record({
        revokedAt: new Date(NOW.getTime() - 1000),
        revokedReason: "withdrawn",
      }),
      "payment_group:grp-1": record({ action: { kind: "payment_group", id: "grp-1" } }),
    });
    await expect(
      service.purchaseCaptured({ ...facts, paymentGroupId: "grp-1" }, tx),
    ).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "revoked",
    );
  });

  it("stops and counts expired when the record is older than 30 days", async () => {
    const { service, events, records } = setup({
      "payment:pay-1": record({ capturedAt: new Date(NOW.getTime() - 30 * DAY - 1000) }),
    });
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(records.markUsed).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "expired",
    );
  });

  it("still sends a record that is exactly 30 days old", async () => {
    const { service, events } = setup({
      "payment:pay-1": record({ capturedAt: new Date(NOW.getTime() - 30 * DAY) }),
    });
    await service.purchaseCaptured(facts, tx);
    expect(events.stage).toHaveBeenCalledOnce();
  });

  it("logs only the event name, the outcome and the action kind when it stops", async () => {
    const { service, debug } = setup({
      "payment:pay-1": record({ revokedAt: NOW, revokedReason: "withdrawn" }),
    });
    await service.purchaseCaptured(facts, tx);
    expect(debug).toHaveBeenCalledExactlyOnceWith(
      { name: "Purchase", outcome: "revoked", actionKind: "payment" },
      "marketing_carried_conversion_not_staged",
    );
  });

  it("builds the same event id for a payment however many times it is asked, so a double webhook cannot add a second row", async () => {
    const { service, events } = setup({ "payment:pay-1": record() });
    await service.purchaseCaptured(facts, tx);
    await service.purchaseCaptured(facts, tx);
    const ids = events.stage.mock.calls.map(([e]) => e.eventId);
    expect(ids).toEqual(["payment_captured_pay-1", "payment_captured_pay-1"]);
  });

  it("stages through the marketing event service, whose gate lets a valid carried event into the outbox", async () => {
    const outbox = {
      append: vi.fn().mockResolvedValue(true),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const events = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    const repo = {
      findByActionForUpdate: vi.fn().mockResolvedValue(record()),
      markUsed: vi.fn().mockResolvedValue(true),
    } as unknown as IMarketingConsentRecordRepository;
    const service = new CarriedConsentConversions(
      () => repo,
      events,
      createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" }),
    );

    const afterCommit = await service.purchaseCaptured(facts, tx);
    expect(outbox.append).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "payment_captured_pay-1" }),
      savepoint,
    );
    expect(outbox.markSkipped).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(queue.enqueue).toHaveBeenCalledOnce();
  });
});

describe("CarriedConsentConversions.privateSalePaymentSettled", () => {
  const settled = { dealPaymentId: "dp-1", valueMinor: 4_800_000, currency: "GBP" };
  const psRecord = (id = "dp-1", over: Partial<MarketingConsentRecord> = {}) =>
    record({ action: { kind: "private_sale_payment", id }, ...over });

  it("stages a lot-free Purchase for the payment id recorded at POST /private-sales/:ref/payment", async () => {
    const { service, events, records } = setup({
      "private_sale_payment:dp-1": psRecord(),
    });
    const afterCommit = await service.privateSalePaymentSettled(settled, tx);
    const expected = expect.objectContaining({
      name: "Purchase",
      eventId: "private_sale_paid_dp-1",
      userIdOrAnon: { kind: "user", userId: "user-7" },
      customData: { paymentId: "dp-1", valueMinor: 4_800_000, currencyCode: "GBP" },
    });
    expect(events.stage).toHaveBeenCalledExactlyOnceWith(expected, savepoint);
    expect(records.markUsed).toHaveBeenCalledWith({ kind: "private_sale_payment", id: "dp-1" });
    expect(events.enqueue).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(events.enqueue).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it("finds nothing under another payment's id", async () => {
    const { service, events } = setup({ "private_sale_payment:dp-2": psRecord("dp-2") });
    await expect(service.privateSalePaymentSettled(settled, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "no_record",
    );
  });

  it("stops when the record was revoked", async () => {
    const { service, events } = setup({
      "private_sale_payment:dp-1": psRecord("dp-1", { revokedAt: NOW, revokedReason: "withdrawn" }),
    });
    await expect(service.privateSalePaymentSettled(settled, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
  });
});

describe("CarriedConsentConversions failures", () => {
  it("contains a failed read: counts failed, logs the event name and action kind only, returns null", async () => {
    const { service, records, events, log } = setup({ "payment:pay-1": record() });
    records.findByActionForUpdate.mockRejectedValueOnce(new Error("boom user-7 pay-1"));
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "failed",
    );
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      { name: "Purchase", actionKind: "payment" },
      "marketing_carried_conversion_failed",
    );
  });

  it("contains a failed staging and a failed mark, both inside the savepoint", async () => {
    const { service, events, records } = setup({ "payment:pay-1": record() });
    events.stage.mockRejectedValueOnce(new Error("db"));
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    records.markUsed.mockRejectedValueOnce(new Error("db"));
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledTimes(2);
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenLastCalledWith("Purchase", "failed");
  });

  it("returns null when the savepoint itself cannot be opened", async () => {
    const { service } = setup({ "payment:pay-1": record() });
    const broken = {
      transaction: vi.fn().mockRejectedValue(new Error("savepoint")),
    } as unknown as Database;
    await expect(
      service.identityCheckApproved({ kycSessionId: "k", userId: "u" }, broken),
    ).resolves.toBeNull();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "CompleteRegistration",
      "failed",
    );
  });

  it("counts duplicate and leaves the record unused when the event id already has a row", async () => {
    const { service, events, records } = setup({ "payment:pay-1": record() });
    events.stage.mockResolvedValueOnce(false);
    await expect(service.purchaseCaptured(facts, tx)).resolves.toBeNull();
    expect(records.markUsed).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "Purchase",
      "duplicate",
    );
  });

  it("locks the record it reads, so a withdrawal waits for the capture", async () => {
    const { service, records } = setup({ "payment:pay-1": record() });
    await service.purchaseCaptured(facts, tx);
    expect(records.findByActionForUpdate).toHaveBeenCalledWith({ kind: "payment", id: "pay-1" });
  });
});

describe("CarriedConsentConversions.identityCheckApproved", () => {
  const approval = { kycSessionId: "kyc-1", userId: "user-7" };
  const kycRecord = (over: Partial<MarketingConsentRecord> = {}) =>
    record({ action: { kind: "kyc_session", id: "kyc-1" }, ...over });

  it("stages a CompleteRegistration looked up by our verification id", async () => {
    const { service, events, records } = setup({ "kyc_session:kyc-1": kycRecord() });

    const afterCommit = await service.identityCheckApproved(approval, tx);

    expect(records.findByActionForUpdate).toHaveBeenCalledExactlyOnceWith({
      kind: "kyc_session",
      id: "kyc-1",
    });
    const expected = {
      name: "CompleteRegistration",
      eventId: "kyc_approved_user-7",
      eventTime: Math.floor(NOW.getTime() / 1000),
      actionSource: "system_generated",
      userIdOrAnon: { kind: "user", userId: "user-7" },
      consent: {
        marketing: true,
        analytics: false,
        basis: "consent",
        source: "carried",
        capturedAt: Math.floor((NOW.getTime() - DAY) / 1000),
      },
      clickIds: { fbp: "fb.1.1.2", fbc: "fb.1.1.abc" },
      customData: { kycStatus: "approved" },
    };
    expect(events.stage).toHaveBeenCalledExactlyOnceWith(expected, savepoint);
    expect(records.markUsed).toHaveBeenCalledWith({ kind: "kyc_session", id: "kyc-1" });
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith(
      "CompleteRegistration",
      "staged",
    );
    expect(events.enqueue).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(events.enqueue).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it.each([
    ["no_record", undefined],
    ["revoked", kycRecord({ revokedAt: NOW, revokedReason: "denied_on_restart" })],
    ["expired", kycRecord({ capturedAt: new Date(NOW.getTime() - 31 * DAY) })],
  ] as const)("stops and counts %s", async (outcome, stored) => {
    const { service, events } = setup({ "kyc_session:kyc-1": stored });
    await expect(service.identityCheckApproved(approval, tx)).resolves.toBeNull();
    expect(events.stage).not.toHaveBeenCalled();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledExactlyOnceWith(
      "CompleteRegistration",
      outcome,
    );
  });
});

describe("DisabledServerConversions", () => {
  it("stages nothing and counts flag_off for each event", async () => {
    const service = new DisabledServerConversions();
    await expect(service.purchaseCaptured()).resolves.toBeNull();
    await expect(service.privateSalePaymentSettled()).resolves.toBeNull();
    await expect(service.identityCheckApproved()).resolves.toBeNull();
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith("Purchase", "flag_off");
    expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith(
      "CompleteRegistration",
      "flag_off",
    );
  });
});

describe("serverConversionsForMode", () => {
  const deps = () => {
    const { service: _s, records, events, recordsIn } = setup({ "payment:pay-1": record() });
    const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
    return { records, events, recordsIn, log };
  };

  it.each(["off", "record"] as const)(
    "with the flag %s reads and stages nothing and counts flag_off",
    async (mode) => {
      const { records, events, recordsIn, log } = deps();
      const conversions = serverConversionsForMode(mode, [recordsIn, events, log]);
      await expect(conversions.purchaseCaptured(facts, tx)).resolves.toBeNull();
      await expect(
        conversions.identityCheckApproved({ kycSessionId: "kyc-1", userId: "user-7" }, tx),
      ).resolves.toBeNull();
      expect(recordsIn).not.toHaveBeenCalled();
      expect(records.findByActionForUpdate).not.toHaveBeenCalled();
      expect(events.stage).not.toHaveBeenCalled();
      expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith("Purchase", "flag_off");
      expect(recordMarketingCarriedConversionOutcome).toHaveBeenCalledWith(
        "CompleteRegistration",
        "flag_off",
      );
    },
  );

  it("with the flag send stages", async () => {
    const { events, recordsIn, log } = deps();
    await serverConversionsForMode("send", [recordsIn, events, log]).purchaseCaptured(facts, tx);
    expect(events.stage).toHaveBeenCalledOnce();
  });
});
