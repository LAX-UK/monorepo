import type { ConnectionStatus } from "@/lib/realtime/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSocketHealthAdapter,
  resetSocketHealthAdapterForTests,
} from "./socket-health-adapter";

type AckFn = (err: unknown, res: unknown) => void;
type Handler = (...args: unknown[]) => void;

/** A socket whose probe answers are given by the test, one at a time. */
function buildSocket() {
  const handlers = new Map<string, Set<Handler>>();
  const acks: { fn: AckFn; sentAt: number }[] = [];
  const api = {
    connected: true,
    on(ev: string, fn: Handler) {
      const set = handlers.get(ev) ?? new Set<Handler>();
      set.add(fn);
      handlers.set(ev, set);
      return api;
    },
    io: { on: vi.fn() },
    fire(ev: string, ...args: unknown[]) {
      for (const fn of [...(handlers.get(ev) ?? [])]) fn(...args);
    },
    timeout() {
      return {
        emit(_ev: string, _payload: unknown, ack: AckFn) {
          acks.push({ fn: ack, sentAt: now });
        },
      };
    },
    /** Answers the oldest unanswered probe, as if it took `rttMs`. */
    answer(rttMs: number) {
      const probe = acks.shift();
      if (!probe) return;
      now = probe.sentAt + rttMs;
      probe.fn(null, { ok: true, serverNow: Date.now() });
    },
    fail() {
      acks.shift()?.fn(new Error("timeout"), null);
    },
    pending: () => acks.length,
  };
  return api;
}

let now = 0;
const fakeRef = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("@/lib/socket", () => ({ getSocket: () => fakeRef.current }));
vi.mock("@/lib/time/browser-clock-sync.client", () => ({
  browserClockSync: () => ({ notifyReconnected: vi.fn(), observeServerNow: vi.fn() }),
}));

describe("socket health across a reconnect", () => {
  let socket: ReturnType<typeof buildSocket>;
  let last: ConnectionStatus;

  beforeEach(() => {
    now = 1000;
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => now);
    resetSocketHealthAdapterForTests();
    socket = buildSocket();
    fakeRef.current = socket;
    const health = createSocketHealthAdapter();
    health.subscribe((s) => {
      last = s;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("smooths samples on one connection", () => {
    socket.answer(1000);
    expect(last.rttMs).toBeCloseTo(1000);
    vi.advanceTimersByTime(5000);
    socket.answer(100);
    expect(last.rttMs).toBeCloseTo(0.3 * 100 + 0.7 * 1000);
  });

  it("measures a new connection from scratch, not from the old connection's average", () => {
    socket.answer(2000);
    expect(last.rttMs).toBeCloseTo(2000);

    // Sign-in: the socket drops and comes back with the new session.
    socket.fire("disconnect", "io server disconnect");
    expect(last.state).toBe("offline");
    expect(last.rttMs).toBeNull();
    socket.fire("connect");
    expect(last.state).toBe("online");
    expect(last.rttMs).toBeNull();

    socket.answer(80);
    expect(last.rttMs).toBeCloseTo(80);
    vi.advanceTimersByTime(5000);
    socket.answer(80);
    expect(last.rttMs).toBeCloseTo(80);
  });

  it("ignores a probe answer, or a missing one, from before the reconnect", () => {
    // A probe is on the wire when the socket drops; the new connection sends its own on connect.
    socket.fire("disconnect", "transport close");
    socket.fire("connect");
    expect(last.state).toBe("online");
    expect(socket.pending()).toBe(2);

    // The old probe's ack times out after the new connection is up: it says nothing about it.
    socket.fail();
    expect(last.state).toBe("online");

    // The new connection's own probe is the first sample.
    socket.answer(80);
    expect(last.rttMs).toBeCloseTo(80);
  });

  it("does not take a late answer from the old connection as a sample of the new one", () => {
    socket.fire("disconnect", "transport close");
    socket.fire("connect");

    socket.answer(1900);
    expect(last.rttMs).toBeNull();

    socket.answer(80);
    expect(last.rttMs).toBeCloseTo(80);
  });

  it("starts the average again after a long gap between samples", () => {
    socket.answer(2000);
    vi.advanceTimersByTime(60_000);
    socket.answer(90);
    expect(last.rttMs).toBeCloseTo(90);
  });

  it("still marks the live connection offline when its own probe fails", () => {
    socket.answer(100);
    vi.advanceTimersByTime(5000);
    socket.fail();
    expect(last.state).toBe("offline");
  });
});
