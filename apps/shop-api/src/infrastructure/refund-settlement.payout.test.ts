import type { Database } from "@auction/db";
import { shopPayoutLedger } from "@auction/db/schema";
import { describe, expect, it, vi } from "vitest";
import { applyPayoutEffectsForRefund } from "./refund-settlement.js";

type Refund = { orderLineId: string | null; amountPence?: number; status: string };

/**
 * A transaction double for one order with one 10,000 pence line and one unpaid payout. Rows come
 * back in the order `applyPayoutEffectsForRefund` asks for them; payout ledger updates are kept.
 */
function createTx(options: { refunds: Refund[]; payoutStatus?: string }) {
  const ledgerUpdates: Array<Record<string, unknown>> = [];
  const succeeded = options.refunds
    .filter((refund) => refund.status === "succeeded")
    .map((refund) => ({ amountPence: refund.amountPence ?? 0, orderLineId: refund.orderLineId }));
  const unsettled = options.refunds
    .filter((refund) => refund.status === "pending" || refund.status === "failed")
    .map((refund) => ({ orderLineId: refund.orderLineId }));
  const queue: unknown[][] = [
    [{ id: "line-1", unitPricePence: 10000, kind: "edition" }],
    succeeded,
    unsettled,
    [{ id: "payout-1", status: options.payoutStatus ?? "due" }],
  ];
  const tx = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({ where: vi.fn(async () => queue.shift() ?? []) })),
    })),
    update: vi.fn((table: unknown) => ({
      set: vi.fn((set: Record<string, unknown>) => ({
        where: vi.fn(() => {
          if (table === shopPayoutLedger) ledgerUpdates.push(set);
          return { returning: vi.fn(async () => []) };
        }),
      })),
    })),
  };
  return { tx: tx as unknown as Database, ledgerUpdates };
}

const run = (refunds: Refund[], total = 10000) => {
  const succeededTotal = refunds
    .filter((refund) => refund.status === "succeeded")
    .reduce((sum, refund) => sum + (refund.amountPence ?? 0), 0);
  const { tx, ledgerUpdates } = createTx({ refunds });
  return applyPayoutEffectsForRefund(tx, "order-1", total, succeededTotal).then(
    () => ledgerUpdates,
  );
};

describe("applyPayoutEffectsForRefund, refund review block", () => {
  it("sets the block while a partial refund is still pending", async () => {
    const updates = await run([
      { orderLineId: "line-1", amountPence: 2000, status: "succeeded" },
      { orderLineId: "line-1", amountPence: 1000, status: "pending" },
    ]);
    expect(updates.map((set) => set.blockedReason)).toContain("refund_review");
    expect(updates.some((set) => set.blockedReason === null)).toBe(false);
  });

  it("sets the block while a refund that named no line is pending", async () => {
    const updates = await run([{ orderLineId: null, amountPence: 1000, status: "pending" }]);
    expect(updates).toEqual([{ blockedReason: "refund_review" }]);
  });

  it("keeps the block when a refund failed", async () => {
    const updates = await run([
      { orderLineId: "line-1", amountPence: 2000, status: "succeeded" },
      { orderLineId: "line-1", amountPence: 1000, status: "failed" },
    ]);
    expect(updates.map((set) => set.blockedReason)).toContain("refund_review");
    expect(updates.some((set) => set.blockedReason === null)).toBe(false);
  });

  it("takes the refunded amount off the payout and lifts the block once the refund succeeded", async () => {
    const updates = await run([{ orderLineId: "line-1", amountPence: 2500, status: "succeeded" }]);
    expect(updates[0]).toMatchObject({ deductionsPence: 2500 });
    expect(updates[1]).toEqual({ blockedReason: null });
  });

  it("ignores a refund on another line", async () => {
    const updates = await run([{ orderLineId: "line-2", amountPence: 1000, status: "pending" }]);
    expect(updates).toEqual([{ blockedReason: null }]);
  });

  it("does the same on a replay", async () => {
    const refunds: Refund[] = [{ orderLineId: "line-1", amountPence: 2500, status: "succeeded" }];
    const plain = (updates: Array<Record<string, unknown>>) =>
      updates.map((set) => ({
        deductionsPence: set.deductionsPence,
        blockedReason: set.blockedReason,
      }));
    expect(plain(await run(refunds))).toEqual(plain(await run(refunds)));
  });

  it("cancels the payout instead when the line is fully refunded", async () => {
    const updates = await run([{ orderLineId: "line-1", amountPence: 10000, status: "succeeded" }]);
    expect(updates).toEqual([{ status: "cancelled", blockedReason: "refund" }]);
  });
});
