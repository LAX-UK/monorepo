import type { Database } from "@auction/db";
import {
  DrizzleApprovedRegistrationPaddleWriter,
  DrizzleAtgLinkReader,
  DrizzleAutomaticSalePaddleWriter,
  DrizzleSalePaddleBackfillReader,
  DrizzleSalePaddleStandingReader,
} from "@auction/persistence/repositories";
import { DomainEventSink } from "../services/domain-event-sink.js";
import { DomainEventPublisher } from "../services/domain-event.publisher.js";
import {
  DEFAULT_PADDLE_BACKFILL_OPTIONS,
  type PaddleBackfillDeps,
  SalePaddleBackfillService,
} from "../services/sale-paddle-backfill.service.js";
import { SalePaddleService } from "../services/sale-paddle.service.js";

/**
 * The paddle backfill on the API's database connection. It reuses the writers every other paddle
 * path uses; only the trigger differs, so its events and metrics say `backfill`.
 */
export function createSalePaddleBackfill(
  db: Database,
  log: PaddleBackfillDeps["log"],
): SalePaddleBackfillService {
  const events = new DomainEventSink(new DomainEventPublisher(), db);
  const standing = new DrizzleSalePaddleStandingReader(db);
  const channels = new DrizzleAtgLinkReader(db);
  const { lockTimeoutMs, statementTimeoutMs } = DEFAULT_PADDLE_BACKFILL_OPTIONS;
  return new SalePaddleBackfillService({
    reader: new DrizzleSalePaddleBackfillReader(db),
    standing,
    ensurer: new SalePaddleService(
      standing,
      new DrizzleAutomaticSalePaddleWriter(db),
      events,
      { lockTimeoutMs, statementTimeoutMs },
      channels,
      null,
      "backfill",
    ),
    approvedWriter: new DrizzleApprovedRegistrationPaddleWriter(db),
    events,
    channels,
    log,
  });
}
