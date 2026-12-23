import { afterEach, describe, expect, it, vi } from "vitest";
import { createIntervalLoop } from "./interval-loop.js";

const log = { error: vi.fn() } as never;

afterEach(() => {
  vi.useRealTimers();
});

describe("interval loop", () => {
  it("runs again after the interval, and carries on after a failure", async () => {
    vi.useFakeTimers();
    const step = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(undefined);
    const loop = createIntervalLoop({ name: "probe", step, intervalMs: 1_000, log });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(step).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(step).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("does not start another run while one is still going, and stops for good", async () => {
    vi.useFakeTimers();
    const pending: (() => void)[] = [];
    const step = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
    );
    const loop = createIntervalLoop({ name: "probe", step, intervalMs: 100, log });
    loop.start();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(step).toHaveBeenCalledTimes(1);
    loop.stop();
    for (const finish of pending) finish();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("waits for the run in progress when stopped", async () => {
    vi.useFakeTimers();
    const events: string[] = [];
    const step = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      events.push("step done");
    });
    const loop = createIntervalLoop({ name: "probe", step, intervalMs: 100, log });
    loop.start();
    await vi.advanceTimersByTimeAsync(100);
    const stopping = loop.stop().then(() => events.push("stopped"));
    await vi.advanceTimersByTimeAsync(1_000);
    await stopping;
    expect(events).toEqual(["step done", "stopped"]);
  });

  it("keeps one loop's slow step from delaying another", async () => {
    vi.useFakeTimers();
    const slow = vi.fn(() => new Promise<void>(() => undefined));
    const fast = vi.fn().mockResolvedValue(undefined);
    const a = createIntervalLoop({ name: "slow", step: slow, intervalMs: 100, log });
    const b = createIntervalLoop({ name: "fast", step: fast, intervalMs: 100, log });
    a.start();
    b.start();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fast.mock.calls.length).toBeGreaterThan(5);
    a.stop();
    b.stop();
  });
});
