import type { SalePastPlannedEndCandidate } from "@auction/persistence/interfaces";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { runSalePastPlannedEndSweepJob } from "./sale-past-planned-end-sweep.js";

const log = pino({ level: "silent" });
const NOW = new Date("2026-12-07T12:00:00Z");

const candidate = (
  over: Partial<SalePastPlannedEndCandidate> = {},
): SalePastPlannedEndCandidate => ({
  saleId: "sale1",
  saleTitle: "Winter Sale",
  saleEndTime: new Date("2026-12-07T09:00:00Z"),
  openLots: 3,
  ...over,
});

function setup(candidates: SalePastPlannedEndCandidate[], raise = vi.fn().mockResolvedValue(true)) {
  const listCandidates = vi.fn().mockResolvedValue(candidates);
  return {
    listCandidates,
    raise,
    run: () =>
      runSalePastPlannedEndSweepJob({
        reader: { listCandidates } as never,
        alerts: { raise },
        log,
        now: () => NOW,
      }),
  };
}

describe("runSalePastPlannedEndSweepJob", () => {
  it("asks for sales past their end, in a bounded batch", async () => {
    const t = setup([]);
    await t.run();
    expect(t.listCandidates).toHaveBeenCalledWith({ endedBefore: NOW, limit: 100 });
  });

  it("alerts a sale past its end with open lots", async () => {
    const t = setup([candidate()]);
    expect(await t.run()).toEqual({ overrunning: 1, alerted: 1, failed: 0 });
    expect(t.raise).toHaveBeenCalledWith(candidate(), {
      openLots: 3,
      saleEndTime: candidate().saleEndTime,
    });
  });

  it("lets the domain rule decide over the query", async () => {
    const t = setup([
      candidate({ openLots: 0 }),
      candidate({ saleEndTime: new Date("2026-12-08T09:00:00Z") }),
    ]);
    expect(await t.run()).toEqual({ overrunning: 0, alerted: 0, failed: 0 });
    expect(t.raise).not.toHaveBeenCalled();
  });

  it("does not count an alert for a sale that was already alerted", async () => {
    const t = setup([candidate()], vi.fn().mockResolvedValue(false));
    expect(await t.run()).toEqual({ overrunning: 1, alerted: 0, failed: 0 });
  });

  it("keeps going when one sale cannot be alerted, and counts the failure", async () => {
    const raise = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(true);
    const t = setup([candidate({ saleId: "a" }), candidate({ saleId: "b" })], raise);
    expect(await t.run()).toEqual({ overrunning: 2, alerted: 1, failed: 1 });
  });
});
