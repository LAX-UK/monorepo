import {
  type ISalePaddleEnsurer,
  PostCommitSalePaddleEnsurer,
  SALE_PADDLE_MAX_CONCURRENT,
} from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import {
  DrizzleAutomaticSalePaddleWriter,
  DrizzleSalePaddleStandingReader,
} from "@auction/persistence/repositories";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import {
  type ILotHistoryRefresh,
  SalePaddleService,
  createSalePaddleFailureReporter,
} from "../services/sale-paddle.service.js";

type FailureSink = Parameters<typeof createSalePaddleFailureReporter>[0];

/**
 * The paddle giver every commitment path shares: bids and maximums (through the bid placer),
 * absentee bookings and telephone requests. It runs in the API process only (the worker role holds
 * no grants on the paddle ledger), after the commitment is saved, and never fails or delays what
 * schedules it. At most a couple of attempts run at once; more are dropped and counted.
 */
export function createSalePaddleEnsurer(deps: {
  db: Database;
  events: IDomainEventSink;
  failures: FailureSink;
  /** Where a sale's selling platform is read; a sale run on ATG is never given paddles. */
  channels?: Pick<ISaleChannelReader, "getSaleOwnership"> | null;
  /** Told when a paddle is given on a lot, so open pages re-read its bid history. */
  refresh?: ILotHistoryRefresh | null;
  maxConcurrent?: number;
  /** Overrides the database limits of an attempt. */
  limits?: { lockTimeoutMs: number; statementTimeoutMs: number; transactionTimeoutMs: number };
}): ISalePaddleEnsurer & { drain(): Promise<void> } {
  return new PostCommitSalePaddleEnsurer(
    new SalePaddleService(
      new DrizzleSalePaddleStandingReader(deps.db),
      new DrizzleAutomaticSalePaddleWriter(deps.db),
      deps.events,
      deps.limits,
      deps.channels ?? null,
      deps.refresh ?? null,
    ),
    createSalePaddleFailureReporter(deps.failures),
    deps.maxConcurrent ?? SALE_PADDLE_MAX_CONCURRENT,
  );
}
