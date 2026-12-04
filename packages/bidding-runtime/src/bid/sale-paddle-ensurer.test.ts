import { describe, expect, it, vi } from "vitest";
import {
  type EnsureSalePaddleInput,
  HeldPaddleCache,
  type ISalePaddleFailureReporter,
  PostCommitSalePaddleEnsurer,
} from "./sale-paddle-ensurer.js";

const INPUT: EnsureSalePaddleInput = { userId: "u1", buyerLegalEntityId: "le1", lotId: "lot1" };
const OTHER: EnsureSalePaddleInput = { userId: "u2", buyerLegalEntityId: "le2", lotId: "lot1" };
const THIRD: EnsureSalePaddleInput = { userId: "u3", buyerLegalEntityId: "le3", lotId: "lot1" };

function reporter() {
  return { failed: vi.fn(), dropped: vi.fn() } satisfies ISalePaddleFailureReporter;
}

/** An assigner that stays busy until released, to hold a slot. */
function slowAssigner() {
  const releases: Array<() => void> = [];
  const assign = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        releases.push(resolve);
      }),
  );
  const releaseAll = () => {
    for (const release of releases.splice(0)) release();
  };
  return { assign, releaseAll };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("a bidder known to hold a paddle", () => {
  it("costs no attempt and no slot on later bids, by sale or by lot", async () => {
    const assign = vi.fn().mockResolvedValue({ saleId: "sale-1" });
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter());

    ensurer.ensure(INPUT);
    await ensurer.drain();
    ensurer.ensure(INPUT);
    ensurer.ensure({ ...INPUT, lotId: "lot-2", saleId: "sale-1" });
    await ensurer.drain();

    expect(assign).toHaveBeenCalledOnce();
  });

  it("is asked again when the attempt did not find a paddle held", async () => {
    const assign = vi.fn().mockResolvedValue(undefined);
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter());

    ensurer.ensure(INPUT);
    await ensurer.drain();
    ensurer.ensure(INPUT);
    await ensurer.drain();

    expect(assign).toHaveBeenCalledTimes(2);
  });

  it("is forgotten after the time limit and past the size limit", () => {
    let now = 0;
    const cache = new HeldPaddleCache(1_000, 2, () => now);
    cache.add("a");
    cache.add("b");
    cache.add("c");
    expect([cache.has("a"), cache.has("b"), cache.has("c")]).toEqual([false, true, true]);

    now = 1_001;
    expect([cache.has("b"), cache.has("c")]).toEqual([false, false]);
  });
});

describe("PostCommitSalePaddleEnsurer", () => {
  it("returns at once, however long the assignment takes", () => {
    const { assign } = slowAssigner();
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter());

    // Not a promise: there is nothing for a bid to wait on.
    expect(ensurer.ensure(INPUT)).toBeUndefined();
  });

  it("gives the paddle after the caller's turn, passing the bidder on", async () => {
    const assign = vi.fn().mockResolvedValue(undefined);
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter());

    ensurer.ensure(INPUT);
    expect(assign).not.toHaveBeenCalled();
    await ensurer.drain();

    expect(assign).toHaveBeenCalledWith(INPUT);
  });

  it("records a failure and keeps going, with no unhandled rejection", async () => {
    const boom = new Error("deadlock detected");
    const report = reporter();
    const ensurer = new PostCommitSalePaddleEnsurer(
      { assign: vi.fn().mockRejectedValue(boom) },
      report,
    );

    ensurer.ensure(INPUT);
    await ensurer.drain();

    expect(report.failed).toHaveBeenCalledWith({ input: INPUT, error: boom });
  });

  it("does not raise when recording the failure itself fails", async () => {
    const ensurer = new PostCommitSalePaddleEnsurer(
      { assign: vi.fn().mockRejectedValue(new Error("x")) },
      {
        failed: () => {
          throw new Error("log sink down");
        },
        dropped: () => {
          throw new Error("log sink down");
        },
      },
    );

    expect(() => ensurer.ensure(INPUT)).not.toThrow();
    await expect(ensurer.drain()).resolves.toBeUndefined();
  });

  it("runs at most the cap at once, and drops and counts the rest", async () => {
    const { assign, releaseAll } = slowAssigner();
    const report = reporter();
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, report, 2);

    ensurer.ensure(INPUT);
    ensurer.ensure(OTHER);
    ensurer.ensure(THIRD);
    await settle();

    expect(assign).toHaveBeenCalledTimes(2);
    expect(report.dropped).toHaveBeenCalledOnce();
    expect(report.dropped).toHaveBeenCalledWith(THIRD);
    releaseAll();
    await ensurer.drain();
  });

  it("takes new work again once an attempt finishes", async () => {
    const { assign, releaseAll } = slowAssigner();
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter(), 1);

    ensurer.ensure(INPUT);
    await settle();
    releaseAll();
    await ensurer.drain();
    ensurer.ensure(OTHER);
    await settle();

    expect(assign).toHaveBeenCalledTimes(2);
    releaseAll();
    await ensurer.drain();
  });

  it("does not start a second attempt for a bidder already being given a paddle", async () => {
    const { assign, releaseAll } = slowAssigner();
    const report = reporter();
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, report, 2);

    for (let bid = 0; bid < 20; bid++) ensurer.ensure(INPUT);
    await settle();

    expect(assign).toHaveBeenCalledOnce();
    expect(report.dropped).not.toHaveBeenCalled();
    releaseAll();
    await ensurer.drain();
  });

  it("lets a shutdown wait for the attempts in flight", async () => {
    const { assign, releaseAll } = slowAssigner();
    const ensurer = new PostCommitSalePaddleEnsurer({ assign }, reporter());
    ensurer.ensure(INPUT);
    await settle();

    let drained = false;
    const draining = ensurer.drain().then(() => {
      drained = true;
    });
    await settle();
    expect(drained).toBe(false);

    releaseAll();
    await draining;
    expect(drained).toBe(true);
  });
});
