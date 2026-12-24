import { decideConfirmStage } from "@auction/bidding-runtime";
import type { BidAmountDecision } from "@auction/domain";
import { describe, expect, it, vi } from "vitest";
import { bidAmountGuardTotal } from "../lib/bid-amount-guard-metrics.js";
import {
  WORKER_AMOUNT_GUARD_MODE,
  createWorkerBidAmountGuardObserver,
} from "./create-worker-bid-amount-guard.js";

describe("the worker's amount guard", () => {
  it("counts a capped ceiling under the worker metric, with the API counter's labels", async () => {
    const log = vi.fn();
    createWorkerBidAmountGuardObserver(log).record({
      outcome: "capped_ceiling",
      channel: "absentee",
      lotId: "lot-1",
      multiple: null,
    });
    const metric = await bidAmountGuardTotal.get();
    expect(metric.values).toContainEqual(
      expect.objectContaining({
        labels: { outcome: "capped_ceiling", channel: "absentee" },
        value: 1,
      }),
    );
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "capped_ceiling", lot_id: "lot-1" }),
      "bid amount guard",
    );
  });

  it("runs in enforce mode because it only replays, and a replay is never asked to confirm", () => {
    expect(WORKER_AMOUNT_GUARD_MODE).toBe("enforce");
    const large: BidAmountDecision = {
      kind: "large",
      reference: "2600.00",
      referenceKind: "next_bid",
      factor: "20",
    };
    const action = decideConfirmStage({
      decision: large,
      mode: WORKER_AMOUNT_GUARD_MODE,
      evidence: { kind: "none" },
      absenteeReplay: true,
      lot: { auctionType: "english", buyNowPrice: null },
      committed: "56000.00",
    });
    expect(action).toEqual({ type: "proceed" });
  });
});
