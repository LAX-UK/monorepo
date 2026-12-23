import type {
  IMarketingConsentRecordRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { createBaseLogger } from "../../lib/logger.js";
import { recordMarketingConsentRecordOutcome } from "../../lib/marketing-consent-record-metrics.js";
import type { MarketingConsentRequest } from "../interfaces/marketing-consent-recorder.js";
import {
  type CarriedConsentWithdrawal,
  type MarketingConsentCarryMode,
  MarketingConsentRecorder,
} from "./marketing-consent-recorder.service.js";

vi.mock("../../lib/marketing-consent-record-metrics.js", () => ({
  recordMarketingConsentRecordOutcome: vi.fn(),
}));

const action = { kind: "payment", id: "pay-1" } as const;
const chosenAt = new Date("2026-12-01T10:00:00Z");

const granted: MarketingConsentRequest = {
  ownRequest: true,
  marketingGranted: true,
  meta: { version: 1, chosenAt, marketingOffered: true },
  clickIds: { fbp: "fb.1.1.2", fbc: "fb.1.1.abc" },
};

const tx = { tx: true } as never;

/** The withdrawal runs the revoke and the outbox skip in one transaction, here a fake one. */
function withdrawalFor(records: IMarketingConsentRecordRepository, skipped = 0) {
  const outbox = { skipUnsentCarriedFor: vi.fn().mockResolvedValue(skipped) };
  const recordsIn = vi.fn((_tx: unknown) => records);
  const transactions = {
    runInTransaction: vi.fn(async (fn: (t: never) => Promise<unknown>) => fn(tx)),
  } as unknown as ITransactionRunner & { runInTransaction: ReturnType<typeof vi.fn> };
  const withdrawal = { transactions, recordsIn, outbox } as unknown as CarriedConsentWithdrawal;
  return { withdrawal, outbox, recordsIn, transactions };
}

function setup(mode: MarketingConsentCarryMode = "record") {
  const records = {
    upsert: vi.fn().mockResolvedValue({ revokedAt: null }),
    findByAction: vi.fn(),
    findByActionForUpdate: vi.fn(),
    revokeAllFor: vi.fn().mockResolvedValue(2),
    revokeForAction: vi.fn().mockResolvedValue(true),
    markUsed: vi.fn(),
  } satisfies IMarketingConsentRecordRepository;
  const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
  const warn = vi.spyOn(log, "warn");
  const { withdrawal, outbox, recordsIn, transactions } = withdrawalFor(records);
  return {
    recorder: new MarketingConsentRecorder(records, mode, log, withdrawal),
    records,
    warn,
    outbox,
    recordsIn,
    transactions,
  };
}

describe("MarketingConsentRecorder.record", () => {
  it("records the choice when marketing is granted and the cookie details are known", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", granted);
    expect(records.upsert).toHaveBeenCalledWith({
      subjectId: "user-1",
      action,
      consentVersion: 1,
      consentChosenAt: chosenAt,
      marketingOffered: true,
      fbp: "fb.1.1.2",
      fbc: "fb.1.1.abc",
    });
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("keeps null click ids when the browser sent none", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", { ...granted, clickIds: undefined });
    expect(records.upsert).toHaveBeenCalledWith(expect.objectContaining({ fbp: null, fbc: null }));
  });

  it.each([
    ["denied", { ...granted, marketingGranted: false, meta: undefined, clickIds: undefined }],
    ["not sent", { ownRequest: true, marketingGranted: false }],
  ])("revokes the action's record on a restart where marketing is %s", async (_label, request) => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", request);
    expect(records.revokeForAction).toHaveBeenCalledWith(action, "denied_on_restart");
    expect(records.upsert).not.toHaveBeenCalled();
  });

  it("writes nothing when the cookie timestamp is missing", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", {
      ...granted,
      meta: { version: 1, marketingOffered: true },
    });
    await recorder.record(action, "user-1", { ...granted, meta: undefined });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("writes nothing for a staff request, grant or not", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", { ...granted, ownRequest: false });
    await recorder.record(action, "user-1", { ownRequest: false, marketingGranted: false });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("writes and revokes nothing when the flag is off", async () => {
    const { recorder, records } = setup("off");
    await recorder.record(action, "user-1", granted);
    await recorder.record(action, "user-1", { ownRequest: true, marketingGranted: false });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("records under the send flag as well", async () => {
    const { recorder, records } = setup("send");
    await recorder.record(action, "user-1", granted);
    expect(records.upsert).toHaveBeenCalledTimes(1);
  });

  it("never throws, and logs the action kind without values", async () => {
    const { recorder, records, warn } = setup();
    records.upsert.mockRejectedValue(new Error("db down for user-1 fb.1.1.2"));
    await expect(recorder.record(action, "user-1", granted)).resolves.toBeUndefined();
    records.revokeForAction.mockRejectedValue(new Error("db down"));
    await expect(
      recorder.record(action, "user-1", { ownRequest: true, marketingGranted: false }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    for (const call of warn.mock.calls) {
      expect(JSON.stringify(call)).not.toMatch(/user-1|fb\.1|db down/);
    }
  });
});

describe("MarketingConsentRecorder.revokeAllFor", () => {
  const chosenBefore = new Date("2026-12-10T09:00:00.000Z");

  it("revokes the open records chosen before the given time", async () => {
    const { recorder, records } = setup();
    await expect(recorder.revokeAllFor("user-1", "withdrawn", chosenBefore)).resolves.toBe(2);
    expect(records.revokeAllFor).toHaveBeenCalledWith("user-1", "withdrawn", chosenBefore);
  });

  it("revokes the records and skips the person's unsent carried events (pending and claimed, of any age) in one transaction", async () => {
    const { recorder, records, outbox, recordsIn, transactions } = setup();
    outbox.skipUnsentCarriedFor.mockResolvedValue(3);
    await recorder.revokeAllFor("user-1", "withdrawn", chosenBefore);
    expect(transactions.runInTransaction).toHaveBeenCalledTimes(1);
    expect(recordsIn).toHaveBeenCalledWith(tx);
    expect(records.revokeAllFor).toHaveBeenCalledWith("user-1", "withdrawn", chosenBefore);
    expect(outbox.skipUnsentCarriedFor).toHaveBeenCalledWith("user-1", "consent_withdrawn", tx);
    expect(recordMarketingConsentRecordOutcome).toHaveBeenCalledWith("all", "pending_skipped", 3);
  });

  it("does not count the skip when the transaction fails, and rethrows", async () => {
    vi.mocked(recordMarketingConsentRecordOutcome).mockClear();
    const { recorder, outbox } = setup();
    outbox.skipUnsentCarriedFor.mockRejectedValue(new Error("db down"));
    await expect(recorder.revokeAllFor("user-1", "withdrawn", chosenBefore)).rejects.toThrow(
      "db down",
    );
    expect(recordMarketingConsentRecordOutcome).not.toHaveBeenCalledWith(
      "all",
      "pending_skipped",
      expect.anything(),
    );
  });

  it("counts a failure with action kind all and rethrows", async () => {
    const { recorder, records } = setup();
    records.revokeAllFor.mockRejectedValue(new Error("db down"));
    await expect(recorder.revokeAllFor("user-1", "withdrawn", chosenBefore)).rejects.toThrow(
      "db down",
    );
    expect(recordMarketingConsentRecordOutcome).toHaveBeenCalledWith("all", "failed");
  });

  it("does nothing when the flag is off", async () => {
    const { recorder, records, transactions } = setup("off");
    await expect(recorder.revokeAllFor("user-1", "withdrawn", new Date())).resolves.toBe(0);
    expect(records.revokeAllFor).not.toHaveBeenCalled();
    expect(transactions.runInTransaction).not.toHaveBeenCalled();
  });
});

describe("two browsers with different choices", () => {
  type Row = { chosenAt: Date; revokedAt: Date | null };

  /** Mirrors the repository rules: revoke older choices only; a withdrawal yields to a later choice. */
  function inMemory() {
    const rows = new Map<string, Row>();
    const records = {
      upsert: vi.fn(async (input: { action: { id: string }; consentChosenAt: Date }) => {
        const row = rows.get(input.action.id);
        if (!row || row.revokedAt === null || input.consentChosenAt > row.revokedAt) {
          rows.set(input.action.id, { chosenAt: input.consentChosenAt, revokedAt: null });
        }
        return { revokedAt: rows.get(input.action.id)?.revokedAt ?? null } as never;
      }),
      findByAction: vi.fn(),
      findByActionForUpdate: vi.fn(),
      revokeAllFor: vi.fn(async (_s: string, _r: string, before: Date) => {
        let count = 0;
        for (const row of rows.values()) {
          if (row.revokedAt === null && row.chosenAt < before) {
            row.revokedAt = before;
            count += 1;
          }
        }
        return count;
      }),
      revokeForAction: vi.fn(),
      markUsed: vi.fn(),
    } satisfies IMarketingConsentRecordRepository;
    const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
    return {
      rows,
      recorder: new MarketingConsentRecorder(
        records,
        "record",
        log,
        withdrawalFor(records).withdrawal,
      ),
    };
  }

  const request = (at: Date): MarketingConsentRequest => ({
    ownRequest: true,
    marketingGranted: true,
    meta: { version: 1, chosenAt: at, marketingOffered: true },
  });
  const oldNo = new Date("2026-12-01T10:00:00Z");
  const newYes = new Date("2026-12-10T10:00:00Z");

  it("an old no at sign-in leaves a newer yes open, and its restart still records", async () => {
    const { rows, recorder } = inMemory();
    await recorder.record({ kind: "payment", id: "pay-new" }, "user-1", request(newYes));
    await recorder.revokeAllFor("user-1", "withdrawn", oldNo);
    expect(rows.get("pay-new")?.revokedAt).toBeNull();

    await recorder.record({ kind: "payment", id: "pay-new" }, "user-1", request(newYes));
    expect(rows.get("pay-new")?.revokedAt).toBeNull();
  });

  it("an explicit withdrawal revokes every older record and a later yes records again", async () => {
    const { rows, recorder } = inMemory();
    await recorder.record({ kind: "payment", id: "pay-a" }, "user-1", request(oldNo));
    const withdrawnAt = new Date("2026-12-11T10:00:00Z");
    await recorder.revokeAllFor("user-1", "withdrawn", withdrawnAt);
    expect(rows.get("pay-a")?.revokedAt).toEqual(withdrawnAt);

    await recorder.record({ kind: "payment", id: "pay-a" }, "user-1", request(oldNo));
    expect(rows.get("pay-a")?.revokedAt).toEqual(withdrawnAt);
    await recorder.record(
      { kind: "payment", id: "pay-a" },
      "user-1",
      request(new Date("2026-12-12T10:00:00Z")),
    );
    expect(rows.get("pay-a")?.revokedAt).toBeNull();
  });
});
