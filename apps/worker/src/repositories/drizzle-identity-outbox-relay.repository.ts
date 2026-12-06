import type { Database } from "@auction/db";
import { domainEvent, projectorState } from "@auction/db/schema";
import { identityLifecycleOutbox } from "@auction/identity-db/schema";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import type {
  IIdentityOutboxRelayRepository,
  IdentityOutboxRelayObserver,
  IdentityOutboxRelayResult,
} from "../interfaces/identity-outbox-relay.repository.js";

export const IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR = "identity_lifecycle_outbox_relay";

const RELAY_BATCH_SIZE = 100;

const IDEMPOTENT_DOMAIN_EVENT_TYPES = new Set(["user.registered", "user.email_verified"]);

export type IdentityOutboxRelayOptions = {
  /** How long a batch waits for open writers before it is left for the next run. */
  openWriterWaitMs?: number;
  /** How often the wait looks again. */
  openWriterPollMs?: number;
};

const DEFAULT_OPEN_WRITER_WAIT_MS = 2_000;
const DEFAULT_OPEN_WRITER_POLL_MS = 25;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Copies Identity's outbox rows into the domain event log in id order, with the cursor never
 * moving past a row that could still appear.
 *
 * An id is taken when a writer starts its insert, but the row only becomes visible when that
 * writer commits. So a row with a smaller id can commit after a row with a larger one, and a
 * cursor that simply moved to the highest id seen would skip it for good. The sign-up that writes
 * the "joined via LAX Auctions" row is such a writer.
 *
 * Every insert holds a row-exclusive lock on the outbox from before it takes its id until its
 * transaction ends. So once a batch is read, the relay lists the other sessions holding that lock
 * and waits for those to finish; every id up to the end of the batch is then either visible or
 * gone, and a writer that starts later gets a larger id. The batch is read again after the wait.
 * If a writer stays open past the wait, nothing moves and the next run tries again.
 *
 * Comparing a row's transaction id with the oldest open transaction in the snapshot does not give
 * this guarantee: transaction ids are taken in a different order from outbox ids.
 */
export class DrizzleIdentityOutboxRelayRepository implements IIdentityOutboxRelayRepository {
  private readonly openWriterWaitMs: number;
  private readonly openWriterPollMs: number;

  constructor(
    private readonly db: Database,
    options: IdentityOutboxRelayOptions = {},
  ) {
    this.openWriterWaitMs = options.openWriterWaitMs ?? DEFAULT_OPEN_WRITER_WAIT_MS;
    this.openWriterPollMs = options.openWriterPollMs ?? DEFAULT_OPEN_WRITER_POLL_MS;
  }

  /** The sessions, other than this one, that are writing to the outbox right now. */
  private async openWriters(tx: Tx): Promise<string[]> {
    const result = await tx.execute<{ virtualtransaction: string }>(sql`
      select distinct virtualtransaction
        from pg_locks
       where locktype = 'relation'
         and relation = to_regclass('identity_lifecycle_outbox')
         and mode = 'RowExclusiveLock'
         and granted
         and pid <> pg_backend_pid()
    `);
    return result.rows.map((row) => row.virtualtransaction);
  }

  /** True once none of `writers` still holds the lock, false if they outlast the wait. */
  private async waitForWriters(tx: Tx, writers: readonly string[]): Promise<boolean> {
    const deadline = Date.now() + this.openWriterWaitMs;
    let pending = [...writers];
    while (pending.length > 0) {
      if (Date.now() >= deadline) return false;
      await sleep(this.openWriterPollMs);
      const stillOpen = new Set(await this.openWriters(tx));
      pending = pending.filter((writer) => stillOpen.has(writer));
    }
    return true;
  }

  async relayBatch(observer?: IdentityOutboxRelayObserver): Promise<IdentityOutboxRelayResult> {
    return this.db.transaction(
      async (tx) => {
        await tx
          .insert(projectorState)
          .values({
            projectorName: IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR,
            lastProcessedEventId: 0,
          })
          .onConflictDoNothing();

        const [cursorRow] = await tx
          .select({ cursor: projectorState.lastProcessedEventId })
          .from(projectorState)
          .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR))
          .for("update");

        const cursor = cursorRow?.cursor ?? 0;
        const candidates = await tx
          .select({ id: identityLifecycleOutbox.id })
          .from(identityLifecycleOutbox)
          .where(gt(identityLifecycleOutbox.id, cursor))
          .orderBy(asc(identityLifecycleOutbox.id))
          .limit(RELAY_BATCH_SIZE);
        const batchEnd = candidates[candidates.length - 1]?.id;
        if (batchEnd === undefined) {
          return { relayed: 0, cursor };
        }

        // Writers are listed after the batch is read: one that took an id up to `batchEnd` and
        // has not committed is still holding its lock, so it is on this list.
        if (!(await this.waitForWriters(tx, await this.openWriters(tx)))) {
          return { relayed: 0, cursor };
        }

        // A new statement, so rows committed during the wait are in this read.
        const rows = await tx
          .select()
          .from(identityLifecycleOutbox)
          .where(
            and(gt(identityLifecycleOutbox.id, cursor), lte(identityLifecycleOutbox.id, batchEnd)),
          )
          .orderBy(asc(identityLifecycleOutbox.id));

        for (const row of rows) {
          const insert = tx.insert(domainEvent).values({
            aggregateType: row.aggregateType,
            aggregateId: row.aggregateId,
            eventType: row.eventType,
            payload: row.payload,
            producer: row.producer,
            actorUserId: row.actorUserId,
            correlationId: row.correlationId,
            schemaVersion: row.schemaVersion,
            occurredAt: row.occurredAt,
          });
          if (IDEMPOTENT_DOMAIN_EVENT_TYPES.has(row.eventType)) {
            await insert.onConflictDoNothing();
          } else {
            await insert;
          }
        }

        await observer?.(
          rows.map((row) => ({
            eventType: row.eventType,
            aggregateId: row.aggregateId,
            payload: row.payload,
          })),
        );

        await tx
          .update(projectorState)
          .set({
            lastProcessedEventId: sql`greatest(${projectorState.lastProcessedEventId}, ${batchEnd})`,
            updatedAt: new Date(),
            lastError: null,
          })
          .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));

        return { relayed: rows.length, cursor: batchEnd };
      },
      { isolationLevel: "read committed" },
    );
  }
}
