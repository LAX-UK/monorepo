import type { LegalEntity } from "@auction/accounting-domain";
import type { IDomainEventSink } from "../domain-event-sink.js";

export const BOOKS_CONNECTION_AGGREGATE = "books_connection";
export const BOOKS_CONNECTED = "books_connection.connected";
export const BOOKS_DISCONNECTED = "books_connection.disconnected";

export type BooksDisconnection = {
  actorUserId: string;
  organizationId: string;
  /** Null when the removed connection belonged to no company, or it could not be read. */
  legalEntity: LegalEntity | null;
};

/** What the staff audit log keeps of a Books connect or disconnect. Never a token. */
export interface IBooksConnectionAuditTrail {
  connected(input: {
    actorUserId: string;
    organizationId: string;
    organizationName: string;
    legalEntity: LegalEntity;
    replacedOrganizationIds: readonly string[];
  }): Promise<void>;
  disconnected(input: BooksDisconnection): Promise<void>;
}

/** Writes them as domain events, so they appear in the staff audit log with their actor. */
export class DomainEventBooksConnectionAuditTrail implements IBooksConnectionAuditTrail {
  constructor(private readonly sink: IDomainEventSink) {}

  async connected(input: {
    actorUserId: string;
    organizationId: string;
    organizationName: string;
    legalEntity: LegalEntity;
    replacedOrganizationIds: readonly string[];
  }): Promise<void> {
    await this.sink.publish({
      aggregateType: BOOKS_CONNECTION_AGGREGATE,
      aggregateId: input.organizationId,
      eventType: BOOKS_CONNECTED,
      payload: {
        organizationId: input.organizationId,
        organizationName: input.organizationName,
        legalEntity: input.legalEntity,
        replacedOrganizationIds: [...input.replacedOrganizationIds],
      },
      producer: "apps/api",
      actorUserId: input.actorUserId,
    });
  }

  async disconnected(input: BooksDisconnection): Promise<void> {
    await this.sink.publish({
      aggregateType: BOOKS_CONNECTION_AGGREGATE,
      aggregateId: input.organizationId,
      eventType: BOOKS_DISCONNECTED,
      payload: {
        organizationId: input.organizationId,
        ...(input.legalEntity ? { legalEntity: input.legalEntity } : {}),
      },
      producer: "apps/api",
      actorUserId: input.actorUserId,
    });
  }
}
