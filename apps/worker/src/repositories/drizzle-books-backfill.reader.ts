import type { Database } from "@auction/db";
import { accountingDocument, domainEvent } from "@auction/db/schema";
import { and, asc, count, eq, gt, gte, inArray, lt } from "drizzle-orm";
import type { AccountingEvent } from "../finance/accounting/accounting-event-routes.js";

/**
 * What the Books backfill reads. Read-only, and only rows the worker is already
 * granted: the Shop order's id, number and payment time, the accounting queue, the domain events.
 */
export interface IBooksBackfillReader {
  /**
   * Documents of `target` not sent yet (queued or being sent): the backlog a backfill adds to.
   */
  unsentDocuments(input: {
    readonly product: string;
    readonly provider: "xero" | "books";
    readonly mode: "dry_run" | "test_org" | "live";
  }): Promise<number>;
  /** Domain events of these types in [from, to), by id, after `afterId`, at most `limit`. */
  eventsInWindow(input: {
    readonly eventTypes: readonly string[];
    readonly from: Date;
    readonly to: Date;
    readonly afterId: number | null;
    readonly limit: number;
  }): Promise<readonly AccountingEvent[]>;
}

export class DrizzleBooksBackfillReader implements IBooksBackfillReader {
  constructor(private readonly db: Database) {}

  async unsentDocuments(input: {
    product: string;
    provider: "xero" | "books";
    mode: "dry_run" | "test_org" | "live";
  }): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(accountingDocument)
      .where(
        and(
          eq(accountingDocument.product, input.product as "bid" | "shop" | "lax_art"),
          eq(accountingDocument.targetProvider, input.provider),
          eq(accountingDocument.targetMode, input.mode),
          inArray(accountingDocument.state, ["pending", "sending"]),
        ),
      );
    return Number(row?.n ?? 0);
  }

  async eventsInWindow(input: {
    eventTypes: readonly string[];
    from: Date;
    to: Date;
    afterId: number | null;
    limit: number;
  }): Promise<readonly AccountingEvent[]> {
    if (input.eventTypes.length === 0) return [];
    return this.db
      .select({
        id: domainEvent.id,
        eventType: domainEvent.eventType,
        aggregateId: domainEvent.aggregateId,
        payload: domainEvent.payload,
        occurredAt: domainEvent.occurredAt,
      })
      .from(domainEvent)
      .where(
        and(
          inArray(domainEvent.eventType, [...input.eventTypes]),
          gte(domainEvent.occurredAt, input.from),
          lt(domainEvent.occurredAt, input.to),
          input.afterId !== null ? gt(domainEvent.id, input.afterId) : undefined,
        ),
      )
      .orderBy(asc(domainEvent.id))
      .limit(input.limit);
  }
}
