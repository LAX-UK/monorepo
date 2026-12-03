import type { Database } from "@auction/db";
import { describe, expect, it } from "vitest";
import { DrizzlePaymentRefundReconcileRepository } from "./drizzle-payment-refund-reconcile.repository.js";

/** A database that records, in order, what the repository does inside and outside transactions. */
function fakeDb(rows: Array<{ paymentId: string }>) {
  const events: string[] = [];
  const tx = {
    execute: async () => {
      events.push("tx:lock");
    },
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          events.push(`tx:update:${Object.keys(values).sort().join(",")}`);
        },
      }),
    }),
  };
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
    transaction: async (run: (t: typeof tx) => Promise<void>) => {
      events.push("begin");
      await run(tx);
      events.push("commit");
    },
  };
  return { db: db as unknown as Database, events };
}

describe("DrizzlePaymentRefundReconcileRepository marks", () => {
  it("marks a row reconciled in a transaction, under the payment's lock", async () => {
    const { db, events } = fakeDb([{ paymentId: "pay-1" }]);
    await new DrizzlePaymentRefundReconcileRepository(db).markReconciled("row-1");
    expect(events).toEqual([
      "begin",
      "tx:lock",
      "tx:update:lastError,reconciledAt,updatedAt",
      "commit",
    ]);
  });

  it("marks a row failed in a transaction, under the payment's lock", async () => {
    const { db, events } = fakeDb([{ paymentId: "pay-1" }]);
    await new DrizzlePaymentRefundReconcileRepository(db).markFailed("row-1", "boom", 2);
    expect(events).toEqual([
      "begin",
      "tx:lock",
      "tx:update:attempts,lastError,updatedAt",
      "commit",
    ]);
  });

  it("writes nothing when the row is gone", async () => {
    const { db, events } = fakeDb([]);
    const repo = new DrizzlePaymentRefundReconcileRepository(db);
    await repo.markReconciled("row-1");
    await repo.markFailed("row-1", "boom", 2);
    expect(events).toEqual([]);
  });
});
