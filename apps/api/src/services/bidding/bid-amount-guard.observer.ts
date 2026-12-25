import type { IBidAmountGuardObserver } from "@auction/bidding-runtime";
import { recordBidAmountGuardOutcome } from "../../middleware/metrics.js";

export type BidAmountGuardLog = (fields: Record<string, unknown>, message: string) => void;

/**
 * Counts each decision of the bid amount guard (`auction_api_bid_amount_guard_total`) and writes
 * one structured line for it: the lot, the channel, the outcome and the multiple. No names, no
 * emails and no amounts: amounts are in the audit events only.
 */
export class MetricsBidAmountGuardObserver implements IBidAmountGuardObserver {
  constructor(
    private readonly log: BidAmountGuardLog,
    private readonly count: (
      outcome: string,
      channel: string,
    ) => void = recordBidAmountGuardOutcome,
  ) {}

  record(event: Parameters<IBidAmountGuardObserver["record"]>[0]): void {
    this.count(event.outcome, event.channel);
    this.log(
      {
        event: "bid_amount_guard",
        lot_id: event.lotId,
        channel: event.channel,
        outcome: event.outcome,
        multiple: event.multiple,
        ...(event.rejection ? { rejection: event.rejection } : {}),
      },
      "bid amount guard",
    );
  }
}
