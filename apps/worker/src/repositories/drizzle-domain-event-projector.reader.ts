import type { Database } from "@auction/db";
import { domainEvent, projectorState } from "@auction/db";
import { and, eq, gt, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type {
  DomainEventProjectorRow,
  IDomainEventProjectorReader,
  ListDomainEventsAfterCursorOptions,
} from "../interfaces/domain-event-projector.reader.js";
import type { ProjectorDbConnection } from "../interfaces/worker-db.types.js";
import { rowsFromExecuteResult } from "../projectors/lib/projector-event-rows.js";

export class DrizzleDomainEventProjectorReader implements IDomainEventProjectorReader {
  constructor(private readonly db: Database) {}

  async getById(eventId: number): Promise<DomainEventProjectorRow | null> {
    const [row] = await this.db
      .select({
        id: domainEvent.id,
        eventType: domainEvent.eventType,
        aggregateId: domainEvent.aggregateId,
        payload: domainEvent.payload,
        actorUserId: domainEvent.actorUserId,
        schemaVersion: domainEvent.schemaVersion,
        occurredAt: domainEvent.occurredAt,
      })
      .from(domainEvent)
      .where(eq(domainEvent.id, eventId))
      .limit(1);
    return row ?? null;
  }

  async listAfterCursor(
    cursor: number,
    options?: ListDomainEventsAfterCursorOptions,
  ): Promise<DomainEventProjectorRow[]> {
    const limit = options?.limit ?? 100;
    const eventTypes = options?.eventTypes;
    const base = this.db
      .select({
        id: domainEvent.id,
        eventType: domainEvent.eventType,
        aggregateId: domainEvent.aggregateId,
        payload: domainEvent.payload,
        actorUserId: domainEvent.actorUserId,
        actingLegalEntityId: domainEvent.actingLegalEntityId,
        producer: domainEvent.producer,
        occurredAt: domainEvent.occurredAt,
      })
      .from(domainEvent)
      .where(
        eventTypes && eventTypes.length > 0
          ? and(gt(domainEvent.id, cursor), inArray(domainEvent.eventType, [...eventTypes]))
          : gt(domainEvent.id, cursor),
      )
      .orderBy(domainEvent.id)
      .limit(limit);
    return base;
  }

  async listLockedForProjector(
    projectorName: string,
    limit: number,
    conn: ProjectorDbConnection,
    options?: { eventTypes?: readonly string[] },
  ): Promise<DomainEventProjectorRow[]> {
    const eventTypes = options?.eventTypes?.filter((value) => value.length > 0) ?? [];
    const rows =
      eventTypes.length > 0
        ? await conn.execute(sql`
            select id, event_type, aggregate_id, payload, actor_user_id, occurred_at
            from ${domainEvent}
            where id > (select last_processed_event_id from ${projectorState} where projector_name = ${projectorName})
              and event_type in (${sql.join(
                eventTypes.map((eventType) => sql`${eventType}`),
                sql`, `,
              )})
            order by id
            limit ${limit}
            for update skip locked
          `)
        : await conn.execute(sql`
            select id, event_type, aggregate_id, payload, actor_user_id, occurred_at
            from ${domainEvent}
            where id > (select last_processed_event_id from ${projectorState} where projector_name = ${projectorName})
            order by id
            limit ${limit}
            for update skip locked
          `);
    const events = rowsFromExecuteResult(rows) as Array<{
      id: number | string;
      event_type: string;
      aggregate_id: string;
      payload: unknown;
      actor_user_id?: string | null;
      occurred_at?: Date | string;
    }>;
    return events.map((event) => ({
      id: Number(event.id),
      eventType: event.event_type,
      aggregateId: event.aggregate_id,
      payload: event.payload,
      actorUserId: event.actor_user_id ?? null,
      ...(event.occurred_at ? { occurredAt: new Date(event.occurred_at) } : {}),
    }));
  }
}
