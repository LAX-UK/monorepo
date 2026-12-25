import type { ProjectorDbConnection } from "./worker-db.types.js";

export type DomainEventProjectorRow = {
  id: number;
  eventType: string;
  aggregateId: string;
  payload: unknown;
  actorUserId?: string | null;
  /** The account the event was recorded for, when it names one. */
  actingLegalEntityId?: string | null;
  /** Who wrote the event; `demo-seed` marks invented demo data (no notification follows). */
  producer?: string;
  schemaVersion?: number;
  occurredAt?: Date;
};

export type ListDomainEventsAfterCursorOptions = {
  eventTypes?: readonly string[];
  limit?: number;
};

export interface IDomainEventProjectorReader {
  getById(eventId: number): Promise<DomainEventProjectorRow | null>;
  listAfterCursor(
    cursor: number,
    options?: ListDomainEventsAfterCursorOptions,
  ): Promise<DomainEventProjectorRow[]>;

  /** `FOR UPDATE SKIP LOCKED` poll used by the zoho projector. */
  listLockedForProjector(
    projectorName: string,
    limit: number,
    conn: ProjectorDbConnection,
    options?: { eventTypes?: readonly string[] },
  ): Promise<DomainEventProjectorRow[]>;
}
