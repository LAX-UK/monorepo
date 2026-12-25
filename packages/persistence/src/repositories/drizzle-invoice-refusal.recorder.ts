import type { Database } from "@auction/db";
import { domainEvent } from "@auction/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type { IInvoiceRefusalRecorder } from "../interfaces/invoice-refusal.recorder.js";

const EVENT_TYPE = "bid.invoice_refused_above_ceiling";

/**
 * Reads the event log for the refusal rather than keeping a second record: the check and the
 * insert share one transaction behind an advisory lock, so concurrent runs (API cron, worker,
 * a payer's request) write one event between them. No unique index is needed.
 */
export class DrizzleInvoiceRefusalRecorder implements IInvoiceRefusalRecorder {
  constructor(
    private readonly db: Database,
    /** The process that writes the event, as the other producers name theirs. */
    private readonly producer: "apps/api" | "apps/worker",
  ) {}

  async recordAboveCeiling(input: {
    lotId: string;
    hammer: string;
    ceiling: string;
    buyerLegalEntityId: string | null;
  }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${EVENT_TYPE}:${input.lotId}`}, 0))`,
      );
      const [existing] = await tx
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.aggregateType, "lot"),
            eq(domainEvent.aggregateId, input.lotId),
            eq(domainEvent.eventType, EVENT_TYPE),
            sql`${domainEvent.payload}->>'hammer' = ${input.hammer}`,
            sql`${domainEvent.payload}->>'ceiling' = ${input.ceiling}`,
          ),
        )
        .limit(1);
      if (existing) return false;
      await tx.insert(domainEvent).values({
        aggregateType: "lot",
        aggregateId: input.lotId,
        eventType: EVENT_TYPE,
        payload: { lot_id: input.lotId, hammer: input.hammer, ceiling: input.ceiling },
        producer: this.producer,
        actorUserId: null,
        actingLegalEntityId: input.buyerLegalEntityId,
        schemaVersion: 1,
      });
      return true;
    });
  }
}
