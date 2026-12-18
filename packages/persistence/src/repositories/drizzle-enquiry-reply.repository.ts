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
  OutboundReplyRecord,
  ReplyThreadState,
  ThreadMessageSummary,
} from "../interfaces/enquiry-reply.repository.js";

const m = marketingEnquiryMessage;

const OUTBOUND_COLUMNS = {
  id: m.id,
  enquiryId: m.enquiryId,
  sentByUserId: m.sentByUserId,
  outboxId: m.outboxId,
};

export class DrizzleEnquiryReplyRepository implements IEnquiryReplyRepository {
  constructor(private readonly db: Database) {}

  async findOutboundById(id: string): Promise<OutboundReplyRecord | null> {
    return this.findOutbound(this.db, id);
  }

  async findOutboundByIdInTransaction(
    tx: Database,
    id: string,
  ): Promise<OutboundReplyRecord | null> {
    return this.findOutbound(tx, id);
  }

  private async findOutbound(db: Database, id: string): Promise<OutboundReplyRecord | null> {
    const [row] = await db
      .select(OUTBOUND_COLUMNS)
      .from(m)
      .where(and(eq(m.id, id), eq(m.direction, "outbound")))
      .limit(1);
    return row ?? null;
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

  async insertOutboundInTransaction(tx: Database, input: NewOutboundReply): Promise<void> {
    await tx.insert(m).values({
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
    });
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
