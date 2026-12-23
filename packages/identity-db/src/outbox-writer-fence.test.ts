import { describe, expect, it } from "vitest";
import { type OutboxFenceExecutor, createOutboxWriterFence } from "./outbox-writer-fence.js";

type Row = { virtualtransaction: string; pid: number | string | null; open_for_ms: number | null };

/** An executor that answers each look with the next list of open writers (the last one repeats). */
function executorReturning(looks: Row[][]) {
  const state = { looks: 0 };
  const executor: OutboxFenceExecutor = {
    async execute() {
      const rows = looks[Math.min(state.looks, looks.length - 1)] ?? [];
      state.looks += 1;
      return { rows };
    },
  };
  return { executor, state };
}

function fakeClock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

const writer = (id: string, pid: number | string | null = 10, age: number | null = 500): Row => ({
  virtualtransaction: id,
  pid,
  open_for_ms: age,
});

describe("outbox writer fence", () => {
  it("settles at once when nobody is writing", async () => {
    const { executor, state } = executorReturning([[]]);
    const fence = createOutboxWriterFence({ ...fakeClock() });
    expect(await fence.settle(executor)).toEqual({ settled: true });
    expect(state.looks).toBe(1);
  });

  it("waits until the writers it saw have finished", async () => {
    const { executor, state } = executorReturning([[writer("3/1")], [writer("3/1")], []]);
    const fence = createOutboxWriterFence({ waitMs: 1_000, pollMs: 75, ...fakeClock() });
    expect(await fence.settle(executor)).toEqual({ settled: true });
    expect(state.looks).toBe(3);
  });

  it("does not wait for a writer that starts after the first look", async () => {
    const { executor } = executorReturning([[writer("3/1")], [writer("5/9")]]);
    const fence = createOutboxWriterFence({ waitMs: 1_000, pollMs: 75, ...fakeClock() });
    expect(await fence.settle(executor)).toEqual({ settled: true });
  });

  it("gives up after the wait and names who is still holding on", async () => {
    const { executor } = executorReturning([[writer("3/1", 42, 90_000)]]);
    const fence = createOutboxWriterFence({ waitMs: 300, pollMs: 100, ...fakeClock() });
    expect(await fence.settle(executor)).toEqual({
      settled: false,
      blockers: [{ virtualTransaction: "3/1", pid: 42, openForMs: 90_000 }],
    });
  });

  it("names the blocker even when the wait is already over at the first look", async () => {
    const { executor } = executorReturning([[writer("3/1", 7, null)]]);
    const fence = createOutboxWriterFence({ waitMs: 0, ...fakeClock() });
    expect(await fence.settle(executor)).toEqual({
      settled: false,
      blockers: [{ virtualTransaction: "3/1", pid: 7, openForMs: null }],
    });
  });

  it("reads numbers the database sends as text, and leaves unknown ones empty", async () => {
    const fence = createOutboxWriterFence({ ...fakeClock() });
    const { executor } = executorReturning([[writer("1/2", "55", null)]]);
    expect(await fence.openWriters(executor)).toEqual([
      { virtualTransaction: "1/2", pid: 55, openForMs: null },
    ]);
  });

  it("asks only about this database's public outbox lock, not the caller's own", async () => {
    let seen = "";
    const executor: OutboxFenceExecutor = {
      async execute(query) {
        seen = JSON.stringify(query);
        return { rows: [] };
      },
    };
    await createOutboxWriterFence().openWriters(executor);
    expect(seen).toContain("public.identity_lifecycle_outbox");
    expect(seen).toContain("current_database()");
    expect(seen).toContain("is distinct from pg_backend_pid()");
    expect(seen).toContain("RowExclusiveLock");
  });
});
