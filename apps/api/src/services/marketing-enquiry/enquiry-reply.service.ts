import {
  ENQUIRY_SIGNATURE_FALLBACK_NAME,
  ERASED_ENQUIRY,
  type EnquiryStatus,
  canReplyToEnquiry,
  canViewEnquiry,
  enquiryReplySubject,
  firstNameOf,
} from "@auction/domain";
import type { IFailedEmailRetry, ITransactionalEmailOutbox } from "@auction/email";
import type {
  IEnquiryReplyRepository,
  IMarketingEnquiryRepository,
  ITransactionRunner,
  IUserRepository,
  MarketingEnquiryChange,
  MarketingEnquiryRecord,
  ThreadMessageRecord,
} from "@auction/persistence/interfaces";
import type { AdminEnquiryReply } from "@auction/validators";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type {
  EnquiryReplyResult,
  EnquiryReplySender,
  EnquiryStaffViewer,
  IEnquiryReplies,
} from "../interfaces/marketing-enquiry-service.js";
import type { IRateLimitStore } from "../interfaces/rate-limit-store.js";
import { type EnquiryReplyAddresses, validThreadAddress } from "./enquiry-reply-address.js";
import { buildReplyThreading } from "./enquiry-reply-threading.js";

const ENQUIRY = "marketing_enquiry" as const;

/** Replies per staff member, and per thread, in one window (SR11). */
export const ENQUIRY_REPLY_LIMITS = {
  windowSec: 600,
  perPerson: 20,
  perThread: 5,
} as const;

/** How many of the latest messages the References header is built from. */
const THREAD_WINDOW = 50;
/** The signature when a staff account has no usable name: the one rule the preview shares. */
export const FALLBACK_SIGNATURE_NAME = ENQUIRY_SIGNATURE_FALLBACK_NAME;

/** The key of the acknowledgement's outbox row (see `EmailEnquiryAcknowledgement`). */
export const acknowledgementKey = (enquiryId: string) => `bid-enquiry-received:${enquiryId}`;

/**
 * The key of one send. It is made from the message id the browser chose for this send, so a double
 * click or a retried request queues one email. It holds no address, name or text.
 */
export const replyIdempotencyKey = (messageId: string) => `enquiry-reply:${messageId}`;

type Logger = { info: (obj: Record<string, unknown>, msg: string) => void };

export type EnquiryReplyServiceDeps = {
  enquiries: Pick<
    IMarketingEnquiryRepository,
    "findById" | "lockByIdInTransaction" | "updateInTransaction"
  >;
  replies: IEnquiryReplyRepository;
  /** Staff accounts, for the first name in the signature. */
  users: Pick<IUserRepository, "findById">;
  outbox: ITransactionalEmailOutbox & IFailedEmailRetry;
  addresses: Pick<EnquiryReplyAddresses, "addressFor" | "match">;
  rateLimits: IRateLimitStore;
  transactionRunner: ITransactionRunner;
  events: IDomainEventSink;
  /** The web origin, for the privacy notice link in the footer. */
  webOrigin: string;
  log: Logger;
};

type Refusal = Extract<EnquiryReplyResult, { ok: false }>;

/** The template the replies are queued with. */
export const REPLY_TEMPLATE = "bid-enquiry-reply" as const;

/** Whether the enquiry's own state allows an answer: not erased, not closed (SR9). */
export function enquiryStateRefusal(enquiry: MarketingEnquiryRecord): Refusal | null {
  if (enquiry.email === ERASED_ENQUIRY.email) return { ok: false, error: "enquiry_erased" };
  if (enquiry.status === "closed") return { ok: false, error: "enquiry_closed" };
  return null;
}

/** Thrown inside the transaction to roll it back when the message id turns out to be taken. */
class MessageIdTaken extends Error {}

/**
 * What a send that failed unexpectedly throws. A database error from this route names the whole
 * query with its values, and those are the reply text and subject, so the original error is
 * never passed on: not as a cause, not in the message. Only its Postgres code is kept.
 */
export class EnquiryReplyFailed extends Error {
  constructor(readonly pgCode: string | null) {
    super("The reply could not be queued");
    this.name = "EnquiryReplyFailed";
  }
}

function pgCodeOf(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && typeof current === "object" && current !== null; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/**
 * A staff member answers the sender of an enquiry. The recipient is always the address stored on
 * the enquiry and every header is built here from stored data: the request carries the text, the
 * id of this send and the newest message the person saw, nothing else. The message row, the
 * queued email, the status change, the assignment and the audit events are one transaction, with
 * the enquiry row locked so a second writer waits and then sees the thread as it now is.
 */
export class EnquiryReplyService implements IEnquiryReplies {
  constructor(private readonly deps: EnquiryReplyServiceDeps) {}

  async send(
    viewer: EnquiryStaffViewer,
    sender: EnquiryReplySender,
    enquiryId: string,
    input: AdminEnquiryReply,
  ): Promise<EnquiryReplyResult> {
    const enquiry = await this.deps.enquiries.findById(enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };

    // A send that was already made is answered from what is stored, whatever the thread has
    // become since and without using the rate allowance.
    const earlier = await this.deps.replies.findMessageById(input.messageId);
    if (earlier) return this.replayOf(earlier, enquiry, sender, input.body);

    const stateRefusal = enquiryStateRefusal(enquiry);
    if (stateRefusal) return stateRefusal;

    return this.withAllowance(sender.userId, enquiry.id, async () => {
      const staffName = firstNameOf((await this.deps.users.findById(sender.userId))?.name);
      const result = await this.runQueueing(viewer, sender, enquiry.id, input, staffName);
      if (result.ok) {
        this.deps.log.info(
          { enquiryId: enquiry.id, messageId: result.messageId, replayed: result.replayed },
          "enquiry reply queued",
        );
      }
      return result;
    });
  }

  /**
   * Sends a reply again whose email is "Not sent" (SR8). Who may, and in which states of the
   * enquiry, is the rule of a send; the limits are the send's too. Nothing comes from the request
   * but the two ids: the text, address and headers are what the failed email already holds, and
   * its row is put back in the queue as it is.
   */
  async retry(
    viewer: EnquiryStaffViewer,
    sender: Pick<EnquiryReplySender, "userId">,
    enquiryId: string,
    messageId: string,
  ): Promise<EnquiryReplyResult> {
    const enquiry = await this.deps.enquiries.findById(enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };
    const stateRefusal = enquiryStateRefusal(enquiry);
    if (stateRefusal) return stateRefusal;
    // Not a reply on this enquiry: nothing to retry, and no allowance used finding that out.
    const message = await this.deps.replies.findMessageById(messageId);
    if (!this.isReplyOn(message, enquiry.id)) return { ok: false, error: "reply_not_found" };

    return this.withAllowance(sender.userId, enquiry.id, async () => {
      try {
        const result = await this.deps.transactionRunner.runInTransaction((tx) =>
          this.retryInTransaction(tx, viewer, sender, enquiry.id, messageId),
        );
        if (result.ok) {
          this.deps.log.info(
            { enquiryId: enquiry.id, messageId, replayed: result.replayed },
            "enquiry reply retried",
          );
        }
        return result;
      } catch (error) {
        throw new EnquiryReplyFailed(pgCodeOf(error));
      }
    });
  }

  private isReplyOn(
    message: ThreadMessageRecord | null,
    enquiryId: string,
  ): message is ThreadMessageRecord {
    return message !== null && message.direction === "outbound" && message.enquiryId === enquiryId;
  }

  private async retryInTransaction(
    tx: Parameters<IEnquiryReplyRepository["insertOutboundInTransaction"]>[0],
    viewer: EnquiryStaffViewer,
    sender: Pick<EnquiryReplySender, "userId">,
    enquiryId: string,
    messageId: string,
  ): Promise<EnquiryReplyResult> {
    const { enquiries, replies, outbox, events } = this.deps;
    // Locked, as for a send: an erasure or a close cannot slip in between this read and the write.
    const enquiry = await enquiries.lockByIdInTransaction(tx, enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };
    const stateRefusal = enquiryStateRefusal(enquiry);
    if (stateRefusal) return stateRefusal;

    const message = await replies.findMessageByIdInTransaction(tx, messageId);
    if (!this.isReplyOn(message, enquiry.id) || !message.outboxId) {
      return { ok: false, error: "reply_not_found" };
    }
    // SR17: the thread's own address must still check out before the client is written to again.
    if (!this.threadAddress(enquiry.id)) return { ok: false, error: "reply_address_unavailable" };

    const outcome = await outbox.retryFailedInTransaction(tx, message.outboxId, {
      template: REPLY_TEMPLATE,
      // The address stored on the enquiry, checked against the one the row was queued for.
      to: enquiry.email,
    });
    if (outcome === "not_retryable") return { ok: false, error: "reply_not_retryable" };
    const sent = {
      ok: true as const,
      messageId: message.id,
      outboxId: message.outboxId,
      // A retry changes nothing about the enquiry: not its status, its assignee or its version.
      status: enquiry.status,
    };
    // A retry that was made already (it is queued or being sent): the same answer, nothing new.
    if (outcome === "in_flight") return { ...sent, replayed: true };

    await events.withTx(tx).publish({
      aggregateType: ENQUIRY,
      aggregateId: enquiry.id,
      eventType: "marketing_enquiry.reply_retried",
      // Ids only: never the text or the address.
      payload: {
        enquiryId: enquiry.id,
        messageId: message.id,
        outboxId: message.outboxId,
        senderUserId: sender.userId,
      },
      actorUserId: sender.userId,
    });
    return { ...sent, replayed: false };
  }

  /**
   * Takes the rate allowance, runs the work, and gives the allowance back unless the work queued
   * an email: a send the thread refused, a repeat that found its twin, or a failure is not a send.
   */
  private async withAllowance(
    userId: string,
    enquiryId: string,
    work: () => Promise<EnquiryReplyResult>,
  ): Promise<EnquiryReplyResult> {
    // Taken before the transaction, so two sends cannot both pass the limit.
    const allowance = await this.takeAllowance(userId, enquiryId);
    if ("refusal" in allowance) return allowance.refusal;
    let queued = false;
    try {
      const result = await work();
      queued = result.ok && !result.replayed;
      return result;
    } finally {
      if (!queued) await this.giveBackAllowance(allowance.keys);
    }
  }

  /**
   * The send's transaction. A message id that is taken rolls it back whole and is answered as a
   * conflict. Any other failure is thrown on without the database's own message (see
   * {@link EnquiryReplyFailed}).
   */
  private async runQueueing(
    viewer: EnquiryStaffViewer,
    sender: EnquiryReplySender,
    enquiryId: string,
    input: AdminEnquiryReply,
    staffName: string | null,
  ): Promise<EnquiryReplyResult> {
    try {
      return await this.deps.transactionRunner.runInTransaction((tx) =>
        this.queueInTransaction(tx, viewer, sender, enquiryId, input, staffName),
      );
    } catch (error) {
      if (error instanceof MessageIdTaken) return { ok: false, error: "message_id_in_use" };
      throw new EnquiryReplyFailed(pgCodeOf(error));
    }
  }

  /** Whether this person may answer this enquiry at all: not seen, or seen but not theirs to answer. */
  private refusal(
    viewer: EnquiryStaffViewer,
    enquiry: MarketingEnquiryRecord | null,
  ): Refusal | null {
    if (!enquiry || !canViewEnquiry(enquiry, viewer))
      return { ok: false, error: "enquiry_not_found" };
    if (!canReplyToEnquiry(enquiry, viewer)) return { ok: false, error: "reply_forbidden" };
    return null;
  }

  private replayOf(
    earlier: ThreadMessageRecord,
    enquiry: MarketingEnquiryRecord,
    sender: EnquiryReplySender,
    body: string,
  ): EnquiryReplyResult {
    // The id is this sender's own earlier reply on this enquiry with this same text, or it is not
    // theirs to repeat: a client's message, another enquiry's, another person's send, or other
    // words under the id of a send that was already queued. The stored reply is the record of
    // what was sent (the subject is the server's, so only the text can differ).
    if (
      earlier.direction !== "outbound" ||
      earlier.enquiryId !== enquiry.id ||
      earlier.sentByUserId !== sender.userId ||
      earlier.body !== body
    ) {
      return { ok: false, error: "message_id_in_use" };
    }
    return {
      ok: true,
      messageId: earlier.id,
      outboxId: earlier.outboxId,
      status: enquiry.status,
      replayed: true,
    };
  }

  /**
   * 20 per person and 5 per thread in 10 minutes. Without the counter, nothing is sent. The keys
   * that were counted come back so they can be given back.
   */
  private async takeAllowance(
    userId: string,
    enquiryId: string,
  ): Promise<{ keys: string[] } | { refusal: Refusal }> {
    const { windowSec, perPerson, perThread } = ENQUIRY_REPLY_LIMITS;
    const taken: string[] = [];
    try {
      for (const [key, max] of [
        [`rl:enquiry-reply:person:${userId}`, perPerson],
        [`rl:enquiry-reply:thread:${enquiryId}`, perThread],
      ] as const) {
        const result = await this.deps.rateLimits.increment(key, max, windowSec);
        if (!result.allowed) {
          await this.giveBackAllowance(taken);
          return {
            refusal: {
              ok: false,
              error: "rate_limited",
              ...(result.retryAfterSec !== undefined
                ? { retryAfterSec: result.retryAfterSec }
                : {}),
            },
          };
        }
        taken.push(key);
      }
    } catch {
      await this.giveBackAllowance(taken);
      return { refusal: { ok: false, error: "rate_limit_unavailable" } };
    }
    return { keys: taken };
  }

  /** One use back on each key. Best effort: a store that cannot do it leaves the count standing. */
  private async giveBackAllowance(keys: string[]): Promise<void> {
    const { rateLimits } = this.deps;
    if (!rateLimits.decrement) return;
    for (const key of keys) {
      try {
        await rateLimits.decrement(key);
      } catch {
        // The count stays: the limit errs on the side of fewer sends.
      }
    }
  }

  /** The thread's own address, checked to name this thread before it goes into an email. */
  private threadAddress(enquiryId: string): string | null {
    return validThreadAddress(this.deps.addresses, enquiryId);
  }

  private async queueInTransaction(
    tx: Parameters<IEnquiryReplyRepository["insertOutboundInTransaction"]>[0],
    viewer: EnquiryStaffViewer,
    sender: EnquiryReplySender,
    enquiryId: string,
    input: AdminEnquiryReply,
    staffName: string | null,
  ): Promise<EnquiryReplyResult> {
    const { enquiries, replies, outbox, events } = this.deps;
    // Locked: an erasure, an emailed reply or a second send waits here, and what is read below
    // is the thread as it stands until this transaction ends.
    const enquiry = await enquiries.lockByIdInTransaction(tx, enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };

    const earlier = await replies.findMessageByIdInTransaction(tx, input.messageId);
    if (earlier) return this.replayOf(earlier, enquiry, sender, input.body);

    const stateRefusal = enquiryStateRefusal(enquiry);
    if (stateRefusal) return stateRefusal;

    const thread = await replies.readThreadInTransaction(tx, enquiry.id, {
      acknowledgementIdempotencyKey: acknowledgementKey(enquiry.id),
      recentLimit: THREAD_WINDOW,
    });
    if (thread.newestMessageId !== input.lastSeenMessageId) {
      return { ok: false, error: "thread_changed", newestMessageId: thread.newestMessageId };
    }

    const replyTo = this.threadAddress(enquiry.id);
    if (!replyTo) return { ok: false, error: "reply_address_unavailable" };

    const { inReplyTo, references } = buildReplyThreading(thread);
    const quote = thread.latestClientMessage ?? { body: enquiry.message, at: enquiry.createdAt };
    const { outboxId } = await outbox.enqueueInTransaction(tx, {
      template: REPLY_TEMPLATE,
      // Read from the enquiry under the lock: the request has no address to offer.
      to: enquiry.email,
      category: "transactional",
      stream: "transactional",
      idempotencyKey: replyIdempotencyKey(input.messageId),
      vars: {
        reference: enquiry.reference,
        recipientName: enquiry.name,
        body: input.body,
        signatureName: staffName ?? FALLBACK_SIGNATURE_NAME,
        signatureTeam: sender.signatureTeam,
        quotedText: quote.body,
        quotedAt: quote.at.toISOString(),
        privacyUrl: `${this.deps.webOrigin.replace(/\/$/, "")}/privacy`,
        replyTo,
        ...(inReplyTo ? { inReplyTo } : {}),
        ...(references ? { references } : {}),
      },
    });
    const stored = await replies.insertOutboundInTransaction(tx, {
      id: input.messageId,
      enquiryId: enquiry.id,
      sentByUserId: sender.userId,
      subject: enquiryReplySubject(enquiry.reference),
      body: input.body,
      outboxId,
    });
    // Another send took the id between the look-up above and this insert (another enquiry's
    // transaction does not wait on this one's lock). Nothing of this send may remain.
    if (!stored) throw new MessageIdTaken();
    await replies.deleteDraftInTransaction(tx, enquiry.id, sender.userId);

    const before = { status: enquiry.status, assignedToUserId: enquiry.assignedToUserId };
    const updated = await this.moveEnquiry(tx, enquiry, sender.userId);
    const scoped = events.withTx(tx);
    if (updated.status !== before.status) {
      await scoped.publish({
        aggregateType: ENQUIRY,
        aggregateId: enquiry.id,
        eventType: "marketing_enquiry.status_changed",
        payload: {
          enquiryId: enquiry.id,
          intent: enquiry.intent,
          from: before.status,
          to: updated.status,
        },
        actorUserId: sender.userId,
      });
    }
    if (updated.assignedToUserId !== before.assignedToUserId) {
      await scoped.publish({
        aggregateType: ENQUIRY,
        aggregateId: enquiry.id,
        eventType: "marketing_enquiry.assigned",
        payload: {
          enquiryId: enquiry.id,
          intent: enquiry.intent,
          assignedToUserId: updated.assignedToUserId,
          previousAssignedToUserId: before.assignedToUserId,
          source: "reply",
        },
        actorUserId: sender.userId,
      });
    }
    await scoped.publish({
      aggregateType: ENQUIRY,
      aggregateId: enquiry.id,
      eventType: "marketing_enquiry.reply_sent",
      // Ids and counts only: never the text, the address or the quoted message.
      payload: {
        enquiryId: enquiry.id,
        messageId: input.messageId,
        outboxId,
        senderUserId: sender.userId,
        bodyLength: Array.from(input.body).length,
        statusBefore: before.status,
        statusAfter: updated.status,
      },
      actorUserId: sender.userId,
    });
    return {
      ok: true,
      messageId: input.messageId,
      outboxId,
      status: updated.status,
      replayed: false,
    };
  }

  /**
   * Queuing the answer moves the enquiry to waiting on the client (a converted one stays
   * converted), clears "client replied", and gives an unassigned enquiry to the sender (SR9).
   * Nothing is written, and the version stays, when none of that changes anything.
   */
  private async moveEnquiry(
    tx: Parameters<IEnquiryReplyRepository["insertOutboundInTransaction"]>[0],
    enquiry: MarketingEnquiryRecord,
    senderUserId: string,
  ): Promise<{ status: EnquiryStatus; assignedToUserId: string | null }> {
    const status: EnquiryStatus =
      enquiry.status === "converted" ? "converted" : "waiting_on_client";
    const change: MarketingEnquiryChange = {};
    if (status !== enquiry.status) change.status = status;
    if (enquiry.assignedToUserId === null) change.assignedToUserId = senderUserId;
    if (enquiry.awaitingReplySince) change.clearsAwaitingReply = true;
    if (Object.keys(change).length === 0) {
      return { status: enquiry.status, assignedToUserId: enquiry.assignedToUserId };
    }
    const record = await this.deps.enquiries.updateInTransaction(
      tx,
      enquiry.id,
      enquiry.version,
      change,
    );
    // The row is locked and was just read, so its version cannot have moved on.
    if (!record) throw new Error("enquiry changed while its row was locked");
    return { status: record.status, assignedToUserId: record.assignedToUserId };
  }
}
