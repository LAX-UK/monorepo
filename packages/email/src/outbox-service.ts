import crypto from "node:crypto";
import type { Database } from "@auction/db";
import { emailOutbox, emailSuppression } from "@auction/db/schema";
import type { JobsOptions, Queue } from "bullmq";
import { eq } from "drizzle-orm";
import stringify from "safe-stable-stringify";
import type {
  EmailEnqueueInput,
  FailedEmailRetryOutcome,
  IEmailService,
  IFailedEmailRetry,
  ITransactionalEmailOutbox,
} from "./service.js";
import { suppressionBlocksTemplate } from "./suppression-policy.js";
import type { RecipientResolution, TemplateName } from "./types.js";
import { RECIPIENT_RESOLUTION } from "./types.js";

export type EmailQueuePayload = {
  outboxId: string;
};

/** Minimal queue contract for outbox dispatch (decoupled from BullMQ generic variance). */
export interface EmailQueue {
  add(name: string, data: EmailQueuePayload, opts?: JobsOptions | undefined): Promise<unknown>;
}

/** Adapts a BullMQ queue instance for {@link PostmarkEmailService}. */
export function bindEmailQueue(queue: Queue): EmailQueue {
  return queue as EmailQueue;
}

export function emailHash(email: string): string {
  return crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function hashPayload(value: unknown): string {
  const canonical = stringify(value, undefined, 0) ?? "";
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function defaultIdempotencyKey(input: EmailEnqueueInput, resolution: RecipientResolution): string {
  const recipient =
    resolution === "snapshot" && input.userId
      ? `${input.userId}:${emailHash(input.to)}`
      : (input.userId ?? emailHash(input.to));
  return `${input.template}:${recipient}:${hashPayload(input.vars)}`;
}

/** How the recipient is stored, and the key that makes a repeat of this email the same row. */
function prepare(input: EmailEnqueueInput): {
  resolution: RecipientResolution;
  idempotencyKey: string;
} {
  const resolution = input.recipientResolution ?? RECIPIENT_RESOLUTION[input.template];
  return {
    resolution,
    idempotencyKey: input.idempotencyKey ?? defaultIdempotencyKey(input, resolution),
  };
}

/**
 * When a recipient snapshot is cleared: 30 days after the message is queued. The daily
 * `purge-email-snapshots` job clears the snapshot and the message variables of every finished row
 * past this date; a row still queued or being sent is cleared once its send is over.
 */
function snapshotPurgeDate(now = new Date()): Date {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + 30);
  return d;
}

export class PostmarkEmailService
  implements IEmailService, ITransactionalEmailOutbox, IFailedEmailRetry
{
  constructor(
    private readonly db: Database,
    private readonly emailQueue: EmailQueue,
  ) {}

  async enqueue<T extends EmailEnqueueInput["template"]>(
    input: EmailEnqueueInput<T>,
  ): Promise<{ outboxId: string }> {
    const { resolution, idempotencyKey } = prepare(input);
    const existing = await this.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      // A terminally-failed row (5 exhausted attempts) must not permanently block this
      // notification on every future trigger — e.g. a transient provider outage or a
      // since-fixed recipient issue should not mean the user never gets this email again.
      // Re-arm the same row and re-queue it under a fresh job id (BullMQ dedupes by jobId,
      // and the original job id is the outboxId, so a plain re-add would be swallowed).
      // The row is rewritten from this call's input: the snapshot and variables of an old failed
      // row may have been cleared by the daily purge or by an erasure, and an emptied row would
      // render nothing or fail again.
      if (existing.status === "failed") {
        await this.db
          .update(emailOutbox)
          .set({
            status: "pending",
            attempts: 0,
            lastError: null,
            messageId: null,
            toEmailHash: emailHash(input.to),
            toSnapshot: resolution === "snapshot" ? input.to : null,
            toSnapshotPurgeAt: resolution === "snapshot" ? snapshotPurgeDate() : null,
            vars: input.vars as Record<string, unknown>,
          })
          .where(eq(emailOutbox.id, existing.id));
        await this.emailQueue.add(
          "send-email",
          { outboxId: existing.id },
          {
            jobId: `${existing.id}:retry:${Date.now()}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 30_000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        );
      }
      return { outboxId: existing.id };
    }

    const row = await this.insertOutboxRow(this.db, input, idempotencyKey, resolution);

    if (row.status === "pending") {
      await this.emailQueue.add(
        "send-email",
        { outboxId: row.id },
        {
          jobId: row.id,
          attempts: 5,
          backoff: { type: "exponential", delay: 30_000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      );
    }

    return { outboxId: row.id };
  }

  /** Inserts the outbox row (unless the key already has one) and returns it. */
  private async insertOutboxRow<T extends EmailEnqueueInput["template"]>(
    executor: Database,
    input: EmailEnqueueInput<T>,
    idempotencyKey: string,
    resolution: RecipientResolution,
  ) {
    const toEmailHash = emailHash(input.to);
    const [suppression] = await executor
      .select({ emailHash: emailSuppression.emailHash, reason: emailSuppression.reason })
      .from(emailSuppression)
      .where(eq(emailSuppression.emailHash, toEmailHash))
      .limit(1);

    // An unsubscribe only silences optional mail; bounces and complaints silence everything.
    const suppressed = suppression
      ? suppressionBlocksTemplate(suppression.reason, input.template)
      : false;
    const status = suppressed && input.category === "transactional" ? "suppressed" : "pending";
    const flaggedAddress =
      suppressed &&
      input.category === "auth" &&
      suppression?.reason !== "unsubscribe" &&
      suppression?.reason !== "unsubscribed_marketing";
    const shouldSnapshot = resolution === "snapshot";
    const now = new Date();

    const [inserted] = await executor
      .insert(emailOutbox)
      .values({
        idempotencyKey,
        userId: input.userId ?? null,
        toEmailHash,
        toSnapshot: shouldSnapshot ? input.to : null,
        toSnapshotPurgeAt: shouldSnapshot ? snapshotPurgeDate(now) : null,
        template: input.template,
        vars: input.vars as Record<string, unknown>,
        status,
        stream: input.stream ?? "transactional",
        category: input.category,
        flaggedAddress,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: emailOutbox.id, status: emailOutbox.status });

    const row = inserted ?? (await this.findByIdempotencyKey(idempotencyKey, executor));
    if (!row) {
      throw new Error("Email outbox insert failed and no existing idempotency row was found");
    }
    return row;
  }

  /**
   * Queues the email as part of the caller's transaction: the outbox row commits or rolls back
   * with the change it reports, and the same key never makes a second row. No job is added to the
   * queue here, since the transaction may still roll back; the outbox drain picks the committed
   * pending row up and sends it, with the usual retries.
   *
   * If a row with the same key already exists it is returned as it is: unlike `enqueue`, a failed
   * row is not re-armed or rewritten here.
   */
  async enqueueInTransaction<T extends EmailEnqueueInput["template"]>(
    tx: Database,
    input: EmailEnqueueInput<T>,
  ): Promise<{ outboxId: string }> {
    const { resolution, idempotencyKey } = prepare(input);
    const existing = await this.findByIdempotencyKey(idempotencyKey, tx);
    if (existing) return { outboxId: existing.id };
    const row = await this.insertOutboxRow(tx, input, idempotencyKey, resolution);
    return { outboxId: row.id };
  }

  /**
   * Re-arms a failed row in place (status pending, attempts from zero, error and provider id
   * cleared) and leaves everything else as it was queued. As with `enqueueInTransaction`, no job
   * is added here: the outbox drain picks the committed pending row up. The row is locked, so two
   * retries made together re-arm it once and the second sees it in flight. A row the provider
   * already accepted, or whose address is suppressed for this template, is not retryable.
   */
  async retryFailedInTransaction(
    tx: Database,
    outboxId: string,
    expected: { template: string; to: string },
  ): Promise<FailedEmailRetryOutcome> {
    const [row] = await tx
      .select({
        status: emailOutbox.status,
        template: emailOutbox.template,
        toEmailHash: emailOutbox.toEmailHash,
        toSnapshot: emailOutbox.toSnapshot,
        messageId: emailOutbox.messageId,
      })
      .from(emailOutbox)
      .where(eq(emailOutbox.id, outboxId))
      .for("update")
      .limit(1);
    if (!row) return "not_retryable";
    if (row.status === "pending" || row.status === "sending") return "in_flight";
    if (
      row.status !== "failed" ||
      row.template !== expected.template ||
      row.toEmailHash !== emailHash(expected.to) ||
      // Purged: the address and variables are gone, and an emptied row would send nothing.
      row.toSnapshot === null ||
      // The provider accepted it (it has an id). A second send would reach the person twice and
      // leave the delivery reports of the first attached to a message id this row no longer holds.
      row.messageId !== null
    ) {
      return "not_retryable";
    }
    // An address that bounced or complained since is refused here, at once, instead of being
    // queued and marked suppressed on the next drain.
    const [suppression] = await tx
      .select({ reason: emailSuppression.reason })
      .from(emailSuppression)
      .where(eq(emailSuppression.emailHash, row.toEmailHash))
      .limit(1);
    if (suppression && suppressionBlocksTemplate(suppression.reason, row.template)) {
      return "not_retryable";
    }
    await tx
      .update(emailOutbox)
      .set({
        status: "pending",
        attempts: 0,
        lastError: null,
        messageId: null,
        nextAttemptAt: null,
      })
      .where(eq(emailOutbox.id, outboxId));
    return "requeued";
  }

  private async findByIdempotencyKey(idempotencyKey: string, executor: Database = this.db) {
    const [row] = await executor
      .select({ id: emailOutbox.id, status: emailOutbox.status })
      .from(emailOutbox)
      .where(eq(emailOutbox.idempotencyKey, idempotencyKey))
      .limit(1);
    return row ?? null;
  }
}

export class ConsoleEmailService extends PostmarkEmailService {
  override async enqueue<T extends TemplateName>(
    input: EmailEnqueueInput<T>,
  ): Promise<{ outboxId: string }> {
    console.info(`[ConsoleEmailService] ${input.template} → ${input.to}`);
    return super.enqueue(input);
  }
}
