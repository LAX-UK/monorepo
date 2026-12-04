import {
  BestEffortSalePaddleEnsurer,
  BidPrePlacementValidator,
  type IBidEligibility,
  type IBidPrePlacementCheck,
  type ISalePaddleEnsurer,
  PaddleEnsuringPrePlacementCheck,
} from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import type { ILegalEntityRepository, ISaleModeLookup } from "@auction/persistence/interfaces";
import {
  DrizzleAutomaticSalePaddleWriter,
  DrizzleSalePaddleStandingReader,
} from "@auction/persistence/repositories";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import {
  SalePaddleService,
  createSalePaddleFailureReporter,
} from "../services/sale-paddle.service.js";

type FailureSink = Parameters<typeof createSalePaddleFailureReporter>[0];

/**
 * The paddle giver every bid path shares: bids, maximums, absentee bookings and telephone
 * requests. It runs in the API process only (the worker role holds no grants on the paddle
 * ledger) and never fails or delays what calls it.
 */
export function createSalePaddleEnsurer(deps: {
  db: Database;
  events: IDomainEventSink;
  failures: FailureSink;
  /** Overrides the time an attempt may take before the bid goes ahead without a paddle. */
  deadlineMs?: number;
  /** Overrides how long the sale's paddle lock may be waited for, and how long statements may run. */
  limits?: { lockTimeoutMs: number; statementTimeoutMs: number };
}): ISalePaddleEnsurer {
  return new BestEffortSalePaddleEnsurer(
    new SalePaddleService(
      new DrizzleSalePaddleStandingReader(deps.db),
      new DrizzleAutomaticSalePaddleWriter(deps.db),
      deps.events,
      deps.limits,
    ),
    createSalePaddleFailureReporter(deps.failures),
    deps.deadlineMs,
  );
}

/**
 * The checks every placement passes before its transaction, then the bidder's sale paddle. One
 * instance serves the bid placer and auto-bids.
 */
export function createBidPrePlacement(deps: {
  saleModeLookup: ISaleModeLookup | null;
  legalEntityRepository: ILegalEntityRepository | null;
  bidEligibility: IBidEligibility | null;
  paddles: ISalePaddleEnsurer;
}): IBidPrePlacementCheck {
  return new PaddleEnsuringPrePlacementCheck(
    new BidPrePlacementValidator(
      deps.saleModeLookup,
      deps.legalEntityRepository,
      deps.bidEligibility,
    ),
    deps.paddles,
  );
}
