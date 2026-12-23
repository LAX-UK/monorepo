import type { Database } from "@auction/db";
import type { RecipientResolution, TemplateName, TemplateVarsByName } from "./types.js";

export type EmailCategory = "auth" | "transactional";
export type EmailStream = "transactional" | "broadcast";

export type EmailEnqueueInput<T extends TemplateName = TemplateName> = {
  template: T;
  to: string;
  userId?: string;
  /** When set, overrides {@link RECIPIENT_RESOLUTION} for this row (e.g. ops inbox without `userId`). */
  recipientResolution?: RecipientResolution;
  vars: TemplateVarsByName[T];
  stream?: EmailStream;
  idempotencyKey?: string;
  category: EmailCategory;
};

export interface IEmailService {
  enqueue<T extends TemplateName>(input: EmailEnqueueInput<T>): Promise<{ outboxId: string }>;
}

/**
 * Queues an email inside the caller's database transaction, so it exists exactly when the change
 * it reports is committed. The send happens later, from the outbox, with retries.
 */
export interface ITransactionalEmailOutbox {
  enqueueInTransaction<T extends TemplateName>(
    tx: Database,
    input: EmailEnqueueInput<T>,
  ): Promise<{ outboxId: string }>;
}

/** What putting a failed email back in the queue did. */
export type FailedEmailRetryOutcome =
  /** The failed row is pending again, with its attempts counted from zero. */
  | "requeued"
  /** Already queued or being sent (a retry that was made before): nothing was changed. */
  | "in_flight"
  /** Not failed (sent, suppressed), not this template or address, or its content was purged. */
  | "not_retryable";

/**
 * Puts one terminally failed outbox row back in the queue, as part of the caller's transaction.
 * The row keeps its recipient, template and content: nothing is rewritten, so a retry can only
 * send what was queued, to whom it was queued for.
 */
export interface IFailedEmailRetry {
  retryFailedInTransaction(
    tx: Database,
    outboxId: string,
    expect: { template: TemplateName; to: string },
  ): Promise<FailedEmailRetryOutcome>;
}

export type EmailSenderPayload<T extends TemplateName = TemplateName> = {
  outboxId: string;
  template: T;
  to: string;
  vars: TemplateVarsByName[T];
  stream: EmailStream;
  flaggedAddress: boolean;
  userId?: string | null;
  unsubscribeUrl?: string | null;
};

export interface IEmailSender {
  send<T extends TemplateName>(payload: EmailSenderPayload<T>): Promise<{ messageId: string }>;
}
