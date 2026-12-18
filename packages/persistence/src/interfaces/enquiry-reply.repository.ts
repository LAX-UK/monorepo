import type { Database } from "@auction/db";

/**
 * A message on a thread, of either direction, as far as sending and replaying a send need it.
 * Message ids are one key space, so a send's id is looked up whatever direction its owner has.
 */
export type ThreadMessageRecord = {
  id: string;
  enquiryId: string;
  direction: "inbound" | "outbound";
  sentByUserId: string | null;
  outboxId: string | null;
  /** The text as stored (an erased answer holds the erasure note). */
  body: string;
};

export type NewOutboundReply = {
  /** Made by the browser once per send; the idempotency key of the send is built from it. */
  id: string;
  enquiryId: string;
  sentByUserId: string;
  subject: string;
  body: string;
  outboxId: string;
};

/** One message on the thread, without its text, oldest first when listed. */
export type ThreadMessageSummary = {
  id: string;
  direction: "inbound" | "outbound";
  /** Inbound only: the client's own Message-ID header, one `<id@host>`; null when none was usable. */
  rfcMessageId: string | null;
  /** Outbound only: the provider's id of the sent email (Postmark's MessageID); null until sent. */
  providerMessageId: string | null;
};

/** What a new reply needs to know about the thread it joins. */
export type ReplyThreadState = {
  /** The newest message of either direction; null on a thread with none. */
  newestMessageId: string | null;
  /** The most recent messages, oldest first. A long thread is cut to the last ones. */
  recent: ThreadMessageSummary[];
  /** The client's latest emailed message, to quote back to them. */
  latestClientMessage: { body: string; at: Date } | null;
  /** The provider's id of the acknowledgement email; null when it was not sent or not yet. */
  acknowledgementProviderMessageId: string | null;
};

/** Storage for the replies staff send from the enquiry page. */
export interface IEnquiryReplyRepository {
  /** The message with this id on any thread, or null. Read without a lock, to recognise a repeated send. */
  findMessageById(id: string): Promise<ThreadMessageRecord | null>;
  /** The same, inside the transaction that holds the enquiry's lock. */
  findMessageByIdInTransaction(tx: Database, id: string): Promise<ThreadMessageRecord | null>;
  /**
   * The thread as the next reply will join it. Call it with the enquiry row locked, so no
   * message can be added between this read and the insert.
   */
  readThreadInTransaction(
    tx: Database,
    enquiryId: string,
    options: { acknowledgementIdempotencyKey: string; recentLimit: number },
  ): Promise<ReplyThreadState>;
  /**
   * Stores the reply on the thread, linked to the email that carries it. False, with nothing
   * written, when a message with this id already exists (another send won the race for it).
   */
  insertOutboundInTransaction(tx: Database, input: NewOutboundReply): Promise<boolean>;
  /** Deletes the sender's saved draft of a reply to this enquiry, now that it is sent. */
  deleteDraftInTransaction(tx: Database, enquiryId: string, userId: string): Promise<void>;
}
