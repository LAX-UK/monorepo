import { describe, expect, it } from "vitest";
import {
  RELAY_LAG_ALERT_AFTER_MS,
  RELAY_LAG_REPEAT_ALERT_EVERY_MS,
  createRelayLagWatch,
} from "./identity-outbox-relay-lag.js";

function watch(start = 1_000_000_000_000) {
  let time = start;
  return {
    advance: (ms: number) => {
      time += ms;
    },
    at: (agoMs: number) => new Date(time - agoMs),
    watch: createRelayLagWatch({ now: () => new Date(time) }),
  };
}

describe("identity outbox relay lag", () => {
  it("is not lagging when caught up, or when the oldest row is recent", () => {
    const w = watch();
    expect(w.watch.assess(null)).toEqual({ lagMs: 0, lagging: false, alert: false });
    expect(w.watch.assess(w.at(60_000))).toMatchObject({ lagging: false, alert: false });
  });

  it("is not lagging at exactly the threshold, and is just past it", () => {
    const w = watch();
    expect(w.watch.assess(w.at(RELAY_LAG_ALERT_AFTER_MS)).lagging).toBe(false);
    expect(w.watch.assess(w.at(RELAY_LAG_ALERT_AFTER_MS + 1))).toMatchObject({
      lagging: true,
      alert: true,
    });
  });

  it("alerts once, repeats slowly, and starts over after the relay catches up", () => {
    const w = watch();
    const oldest = w.at(RELAY_LAG_ALERT_AFTER_MS + 1_000);
    expect(w.watch.assess(oldest).alert).toBe(true);
    w.advance(1_000);
    expect(w.watch.assess(oldest).alert).toBe(false);
    w.advance(RELAY_LAG_REPEAT_ALERT_EVERY_MS);
    expect(w.watch.assess(oldest).alert).toBe(true);
    expect(w.watch.assess(null).alert).toBe(false);
    expect(w.watch.assess(oldest).alert).toBe(true);
  });
});
