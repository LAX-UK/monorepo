import type { Database } from "@auction/db";
import {
  emailOutbox,
  marketingEnquiryMessage,
  marketingEnquiryReplyDraft,
} from "@auction/db/schema";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type {
  IEnquiryReplyRepository,
  NewOutboundReply,
  ReplyThreadState,
  ThreadMessageRecord,
  ThreadMessageSummary,
} from "../interfaces/enquiry-reply.repository.js";

const m = marketingEnquiryMessage;

const MESSAGE_COLUMNS = {
  id: m.id,
  enquiryId: m.enquiryId,
  direction: m.direction,
  sentByUserId: m.sentByUserId,
  outboxId: m.outboxId,
  body: m.body,
};

export class DrizzleEnquiryReplyRepository implements IEnquiryReplyRepository {
  constructor(private readonly db: Database) {}

  async findMessageById(id: string): Promise<ThreadMessageRecord | null> {
    return this.findMessage(this.db, id);
  }

  async findMessageByIdInTransaction(
    tx: Database,
    id: string,
  ): Promise<ThreadMessageRecord | null> {
    return this.findMessage(tx, id);
  }

  /** Whatever direction the message has: its id is taken either way. */
  private async findMessage(db: Database, id: string): Promise<ThreadMessageRecord | null> {
    const [row] = await db.select(MESSAGE_COLUMNS).from(m).where(eq(m.id, id)).limit(1);
    if (!row) return null;
    return { ...row, direction: row.direction === "inbound" ? "inbound" : "outbound" };
  }

  async readThreadInTransaction(
    tx: Database,
    enquiryId: string,
    options: { acknowledgementIdempotencyKey: string; recentLimit: number },
  ): Promise<ReplyThreadState> {
    const newestFirst = await tx
      .select({
        id: m.id,
        direction: m.direction,
        rfcMessageId: m.rfcMessageId,
        providerMessageId: emailOutbox.messageId,
      })
      .from(m)
      .leftJoin(emailOutbox, eq(emailOutbox.id, m.outboxId))
      .where(eq(m.enquiryId, enquiryId))
      .orderBy(desc(m.createdAt), desc(m.id))
      .limit(options.recentLimit);
    const recent: ThreadMessageSummary[] = newestFirst
      .map((row) => ({
        id: row.id,
        direction: row.direction === "inbound" ? ("inbound" as const) : ("outbound" as const),
        rfcMessageId: row.direction === "inbound" ? row.rfcMessageId : null,
        providerMessageId: row.direction === "outbound" ? row.providerMessageId : null,
      }))
      .reverse();

    const [latestClient] = await tx
      .select({ body: m.body, at: m.createdAt })
      .from(m)
      .where(and(eq(m.enquiryId, enquiryId), eq(m.direction, "inbound")))
      .orderBy(desc(m.createdAt), desc(m.id))
      .limit(1);

    const [acknowledgement] = await tx
      .select({ messageId: emailOutbox.messageId })
      .from(emailOutbox)
      .where(
        and(
          eq(emailOutbox.idempotencyKey, options.acknowledgementIdempotencyKey),
          isNotNull(emailOutbox.messageId),
        ),
      )
      .limit(1);

    return {
      newestMessageId: newestFirst[0]?.id ?? null,
      recent,
      latestClientMessage: latestClient ?? null,
      acknowledgementProviderMessageId: acknowledgement?.messageId ?? null,
    };
  }

  async insertOutboundInTransaction(tx: Database, input: NewOutboundReply): Promise<boolean> {
    const inserted = await tx
      .insert(m)
      .values({
        id: input.id,
        enquiryId: input.enquiryId,
        direction: "outbound",
        sentByUserId: input.sentByUserId,
        subject: input.subject,
        body: input.body,
        outboxId: input.outboxId,
        // The wall clock, not the transaction's start: two writers queued behind the thread's lock
        // must order by when they wrote, or "the newest message" could name the wrong one.
        createdAt: sql`clock_timestamp()`,
      })
      // A message with this id that another send wrote first is not an error: the caller answers
      // 409. The database error would carry the reply text in its message.
      .onConflictDoNothing()
      .returning({ id: m.id });
    return inserted.length > 0;
  }

  async deleteDraftInTransaction(tx: Database, enquiryId: string, userId: string): Promise<void> {
    await tx
      .delete(marketingEnquiryReplyDraft)
      .where(
        and(
          eq(marketingEnquiryReplyDraft.enquiryId, enquiryId),
          eq(marketingEnquiryReplyDraft.userId, userId),
        ),
      );
  }
}
