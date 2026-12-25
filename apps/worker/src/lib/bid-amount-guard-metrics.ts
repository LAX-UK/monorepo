import { Counter, type Registry } from "prom-client";

/**
 * What the bid amount guard decided in the worker: the same outcomes and labels as the API's
 * `auction_api_bid_amount_guard_total`, under the worker's prefix. The worker only replays absentee
 * maximums, so the outcome it is there to count is `capped_ceiling`.
 */
export const bidAmountGuardTotal = new Counter({
  name: "auction_worker_bid_amount_guard_total",
  help: "Bid amount guard outcomes by channel",
  labelNames: ["outcome", "channel"] as const,
});

export function bindBidAmountGuardMetrics(reg: Registry): void {
  reg.registerMetric(bidAmountGuardTotal);
}
