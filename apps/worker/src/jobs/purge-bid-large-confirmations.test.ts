import { LARGE_BID_CONFIRMATION_TTL_MS } from "@auction/bidding-runtime";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS,
  bidLargeConfirmationPurgeCutoff,
  purgeBidLargeConfirmations,
} from "./purge-bid-large-confirmations.js";

const log = { info: vi.fn(), warn: vi.fn() };
const DAY_MS = 86_400_000;

beforeEach(() => {
  vi.clearAllMocks();
});

/** A runner whose transactions each delete the next number of rows in `batches`. */
function runnerDeleting(batches: number[]) {
  const answers = [...batches];
  const chain: Record<string, unknown> = {};
  for (const method of ["where", "select", "from", "orderBy", "limit"]) {
    chain[method] = () => chain;
  }
  chain.returning = async () => Array.from({ length: answers.shift() ?? 0 }, (_, i) => ({ id: i }));
  const tx = { delete: () => chain, select: () => chain };
  const runInTransaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(tx));
  return { runner: { runInTransaction } as unknown as ITransactionRunner, runInTransaction };
}

describe("bidLargeConfirmationPurgeCutoff", () => {
  const now = new Date("2026-06-30T12:00:00.000Z");

  it("is now minus the token TTL minus the margin", () => {
    expect(bidLargeConfirmationPurgeCutoff(now).getTime()).toBe(
      now.getTime() - LARGE_BID_CONFIRMATION_TTL_MS - BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS,
    );
  });

  it("puts the default cut-off more than a day behind the token expiry", () => {
    expect(BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS).toBeGreaterThanOrEqual(DAY_MS);
    const usedAt = new Date(now.getTime() - LARGE_BID_CONFIRMATION_TTL_MS - DAY_MS + 1);
    expect(usedAt < bidLargeConfirmationPurgeCutoff(now)).toBe(false);
  });

  it("refuses a margin under one day or one that is not a number", () => {
    expect(() => bidLargeConfirmationPurgeCutoff(now, DAY_MS - 1)).toThrow(RangeError);
    expect(() => bidLargeConfirmationPurgeCutoff(now, Number.NaN)).toThrow(RangeError);
  });

  it("refuses a TTL that is negative or not a finite number", () => {
    expect(() => bidLargeConfirmationPurgeCutoff(now, DAY_MS, -1)).toThrow(RangeError);
    expect(() => bidLargeConfirmationPurgeCutoff(now, DAY_MS, Number.NaN)).toThrow(RangeError);
    expect(() => bidLargeConfirmationPurgeCutoff(now, DAY_MS, Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
    expect(() => bidLargeConfirmationPurgeCutoff(now, DAY_MS, 0)).not.toThrow();
  });

  it("uses the TTL given, so a longer TTL moves the cut-off back", () => {
    const longer = bidLargeConfirmationPurgeCutoff(now, DAY_MS, 2 * LARGE_BID_CONFIRMATION_TTL_MS);
    const normal = bidLargeConfirmationPurgeCutoff(now, DAY_MS);
    expect(normal.getTime() - longer.getTime()).toBe(LARGE_BID_CONFIRMATION_TTL_MS);
  });
});

describe("purgeBidLargeConfirmations", () => {
  it("deletes nothing and stops after one batch when nothing is due", async () => {
    const { runner, runInTransaction } = runnerDeleting([0]);
    expect(await purgeBidLargeConfirmations({ transactionRunner: runner, log })).toEqual({
      deleted: 0,
      batches: 1,
    });
    expect(runInTransaction).toHaveBeenCalledTimes(1);
  });

  it("keeps taking batches while they come back full, and stops at the first short one", async () => {
    const { runner } = runnerDeleting([3, 3, 1]);
    expect(
      await purgeBidLargeConfirmations({ transactionRunner: runner, log, batchSize: 3 }),
    ).toEqual({ deleted: 7, batches: 3 });
  });

  it("stops at the batch limit and says so, leaving the rest to the next run", async () => {
    const { runner, runInTransaction } = runnerDeleting(Array.from({ length: 300 }, () => 1));
    const result = await purgeBidLargeConfirmations({
      transactionRunner: runner,
      log,
      batchSize: 1,
    });
    expect(result.batches).toBe(200);
    expect(runInTransaction).toHaveBeenCalledTimes(200);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ batches: 200 }),
      "purge-bid-large-confirmations: stopped at the batch limit",
    );
  });
});
