import type { Database } from "@auction/db";

export type DomainEventDeliveryStatus =
  | "pending"
  | "processing"
  | "succeeded"
  | "skipped"
  | "retryable"
  | "dead_lettered";

export type DomainEventDeliveryRow = {
  id: number;
  consumer: string;
  eventId: number;
  status: DomainEventDeliveryStatus;
  attempts: number;
  leaseExpiresAt: Date | null;
  nextRetryAt: Date | null;
  idempotencyKey: string | null;
  providerReference: string | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ClaimDomainEventDeliveriesInput = {
  consumer: string;
  batchSize: number;
  leaseMs: number;
  now?: Date;
};

export interface IDomainEventDeliveryRepository {
  claim(input: ClaimDomainEventDeliveriesInput): Promise<DomainEventDeliveryRow[]>;
  renewLease(input: { deliveryId: number; leaseMs: number; now?: Date }): Promise<boolean>;
  markSucceeded(input: {
    deliveryId: number;
    providerReference?: string | null;
    now?: Date;
  }): Promise<void>;
  markSkipped(input: {
    deliveryId: number;
    reason: string;
    providerReference?: string | null;
    now?: Date;
  }): Promise<void>;
  /**
   * Puts skipped deliveries of these event types back to pending, oldest first, at most `limit`.
   * With `reason`, only those skipped for that reason (the skip reason is kept in `last_error`).
   */
  replaySkippedForEventTypes(input: {
    consumer: string;
    eventTypes: readonly string[];
    limit: number;
    reason?: string;
    now?: Date;
  }): Promise<number>;
  /**
   * Closes the consumer's unfinished deliveries of these event types (pending, retryable or
   * dead-lettered; never one being processed) as skipped for `reason`, at most `limit`, oldest
   * first. Returns how many it closed.
   */
  closeOpenForEventTypes(input: {
    consumer: string;
    eventTypes: readonly string[];
    reason: string;
    limit: number;
    now?: Date;
  }): Promise<number>;
  /** How many deliveries `closeOpenForEventTypes` with the same filter would close. */
  countOpenForEventTypes(input: {
    consumer: string;
    eventTypes: readonly string[];
  }): Promise<number>;
  /** How many deliveries `replaySkippedForEventTypes` with the same filter would put back. */
  countSkippedForEventTypes(input: {
    consumer: string;
    eventTypes: readonly string[];
    reason?: string;
  }): Promise<number>;
  scheduleRetry(input: {
    deliveryId: number;
    nextRetryAt: Date;
    lastError: string;
    /** Undo the attempt increment from claim (e.g. circuit open without consuming max attempts). */
    undoAttemptIncrement?: boolean;
    now?: Date;
  }): Promise<void>;
  oldestPendingAt(input: { consumer: string; now?: Date }): Promise<Date | null>;
  deadLetter(input: { deliveryId: number; lastError: string; now?: Date }): Promise<void>;
  replay(input: { deliveryId: number; now?: Date }): Promise<void>;
  ensurePending(input: {
    consumer: string;
    eventId: number;
    idempotencyKey: string;
    now?: Date;
  }): Promise<void>;
  getById(deliveryId: number): Promise<DomainEventDeliveryRow | null>;
  listDeadLettered(input: {
    consumer?: string;
    limit: number;
    offset: number;
  }): Promise<DomainEventDeliveryRow[]>;
}

export type DomainEventDeliveryDb = Database;
