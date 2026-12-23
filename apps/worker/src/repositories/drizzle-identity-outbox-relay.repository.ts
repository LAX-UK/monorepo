import type { Database } from "@auction/db";
import { domainEvent, projectorState } from "@auction/db/schema";
import {
  type OutboxWriterFence,
  createOutboxWriterFence,
} from "@auction/identity-db/outbox-writer-fence";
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

/**
 * Copies Identity's outbox rows into the domain event log in id order, with the cursor never
 * moving past a row that could still appear. The wait for open writers is the outbox writer
 * fence (see `@auction/identity-db/outbox-writer-fence` for why it is sound). If a writer stays
 * open past the wait, nothing moves, the reason is stored on the relay's state row and the next
 * run tries again.
 */
export class DrizzleIdentityOutboxRelayRepository implements IIdentityOutboxRelayRepository {
  constructor(
    private readonly db: Database,
    private readonly fence: OutboxWriterFence = createOutboxWriterFence(),
  ) {}

  async stalledSince(): Promise<Date | null> {
    const [state] = await this.db
      .select({
        cursor: projectorState.lastProcessedEventId,
        movedAt: projectorState.updatedAt,
      })
      .from(projectorState)
      .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
    const [waiting] = await this.db
      .select({ oldest: sql<Date | null>`min(${identityLifecycleOutbox.occurredAt})` })
      .from(identityLifecycleOutbox)
      .where(gt(identityLifecycleOutbox.id, state?.cursor ?? 0));
    if (!waiting?.oldest) return null;
    // The later of the cursor's last move and when the oldest waiting row was written: a backlog
    // being worked through keeps moving the cursor, and a row that arrives after a long quiet
    // spell has only just started waiting.
    const written = new Date(waiting.oldest);
    return state && state.movedAt.getTime() > written.getTime() ? state.movedAt : written;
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
        // has not committed is still holding its lock, so it is on the fence's list.
        const fenced = await this.fence.settle(tx);
        if (!fenced.settled) {
          await tx
            .update(projectorState)
            .set({
              // `updatedAt` is left alone: it says when the cursor last moved.
              lastError: `identity_outbox_relay_waiting_for_writers: ${fenced.blockers.length} open outbox writer(s) held the batch back`,
            })
            .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
          return { relayed: 0, cursor, blockedBy: fenced.blockers };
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
