import type { SaleroomSessionOpenCandidate } from "@auction/persistence/interfaces";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { runSaleroomSessionOpenSweepJob } from "./saleroom-session-open-sweep.js";

const log = pino({ level: "silent" });
const NOW = new Date("2026-12-07T12:00:00Z");

const candidate = (
  over: Partial<SaleroomSessionOpenCandidate> = {},
): SaleroomSessionOpenCandidate => ({
  sessionId: "s1",
  saleId: "sale1",
  saleTitle: "Winter Sale",
  status: "live",
  lastActivityAt: new Date("2026-12-07T08:00:00Z"),
  saleEndTime: new Date("2026-12-07T09:00:00Z"),
  ...over,
});

function setup(
  candidates: SaleroomSessionOpenCandidate[],
  raise = vi.fn().mockResolvedValue(true),
) {
  const listCandidates = vi.fn().mockResolvedValue(candidates);
  return {
    listCandidates,
    raise,
    run: () =>
      runSaleroomSessionOpenSweepJob({
        reader: { listCandidates } as never,
        alerts: { raise },
        log,
        now: () => NOW,
      }),
  };
}

describe("runSaleroomSessionOpenSweepJob", () => {
  it("asks only for sessions past their end and quiet for 2 hours, in a bounded batch", async () => {
    const t = setup([]);
    await t.run();
    expect(t.listCandidates).toHaveBeenCalledWith({
      endedBefore: NOW,
      idleBefore: new Date("2026-12-07T10:00:00Z"),
      limit: 100,
    });
  });

  it("alerts a session left open, saying how long it has been quiet", async () => {
    const t = setup([candidate()]);
    const result = await t.run();
    expect(result).toEqual({ leftOpen: 1, alerted: 1, failed: 0 });
    expect(t.raise).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "s1" }),
      { idleHours: 4, saleEndTime: new Date("2026-12-07T09:00:00Z") },
      new Date("2026-12-07T00:00:00.000Z"),
    );
  });

  it("applies the domain rule to what the query returned", async () => {
    const t = setup([candidate({ lastActivityAt: new Date("2026-12-07T11:00:00Z") })]);
    const result = await t.run();
    expect(result).toEqual({ leftOpen: 0, alerted: 0, failed: 0 });
    expect(t.raise).not.toHaveBeenCalled();
  });

  it("counts a session already alerted today as left open but not alerted again", async () => {
    const t = setup([candidate()], vi.fn().mockResolvedValue(false));
    expect(await t.run()).toEqual({ leftOpen: 1, alerted: 0, failed: 0 });
  });

  it("reports a failed alert and still alerts the sessions behind it", async () => {
    const raise = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(true);
    const t = setup([candidate({ sessionId: "a" }), candidate({ sessionId: "b" })], raise);
    expect(await t.run()).toEqual({ leftOpen: 2, alerted: 1, failed: 1 });
  });
});
