import { BidAmountGuard, type IBidAmountGuardObserver } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import {
  DrizzleBidCeilingReader,
  DrizzleLargeBidConfirmationUseStore,
} from "@auction/persistence/repositories";
import pino from "pino";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";
import { bidAmountGuardTotal } from "../lib/bid-amount-guard-metrics.js";

/**
 * The worker's mode is always `enforce`, and that is deliberate: the worker only REPLAYS absentee
 * maximums that were confirmed when they were booked, and never asks for a confirmation. With no
 * token service (`tokens: null`) a replay is never asked (`absenteeReplay` proceeds in the
 * decision), and anything else large would fail closed rather than pass unchecked. It still
 * enforces the ceiling and caps a maximum above it, and counts that.
 */
export const WORKER_AMOUNT_GUARD_MODE = "enforce" as const;

/** Counts and logs what the guard decided in the worker. Carries no names, emails or amounts. */
export function createWorkerBidAmountGuardObserver(
  log: (fields: Record<string, unknown>, message: string) => void,
  count: (outcome: string, channel: string) => void = (outcome, channel) =>
    bidAmountGuardTotal.inc({ outcome, channel }),
): IBidAmountGuardObserver {
  return {
    record: (event) => {
      count(event.outcome, event.channel);
      log(
        {
          event: "bid_amount_guard",
          lot_id: event.lotId,
          channel: event.channel,
          outcome: event.outcome,
          multiple: event.multiple,
        },
        "bid amount guard",
      );
    },
  };
}

export function createWorkerBidAmountGuard(input: {
  db: Database;
  repoFactory: IRepositoryFactory;
  domainEventSink: IWorkerDomainEventSink;
}): BidAmountGuard {
  const amountLog = pino({ name: "bid-amount-guard" });
  return new BidAmountGuard({
    ceilings: new DrizzleBidCeilingReader(input.db),
    lots: input.repoFactory.root.lot,
    tokens: null,
    uses: new DrizzleLargeBidConfirmationUseStore(),
    mode: WORKER_AMOUNT_GUARD_MODE,
    observer: createWorkerBidAmountGuardObserver((fields, message) =>
      amountLog.info(fields, message),
    ),
    domainEventSink: input.domainEventSink,
  });
}
