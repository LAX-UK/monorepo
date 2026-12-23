import type { Database } from "@auction/db";
import type { EmailSuppressionReason } from "@auction/db/schema";
import {
  emailEvent,
  emailOutbox,
  emailSuppression,
  marketingEnquiryMessage,
} from "@auction/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import type {
  IEnquiryReplyDeliveryReader,
  OutboundReplyDelivery,
} from "../interfaces/enquiry-reply-delivery.reader.js";

const m = marketingEnquiryMessage;

export class DrizzleEnquiryReplyDeliveryReader implements IEnquiryReplyDeliveryReader {
  constructor(private readonly db: Database) {}

  async suppressionReasonFor(emailHash: string): Promise<EmailSuppressionReason | null> {
    const [row] = await this.db
      .select({ reason: emailSuppression.reason })
      .from(emailSuppression)
      .where(eq(emailSuppression.emailHash, emailHash))
      .limit(1);
    return row?.reason ?? null;
  }

  async listOutbound(enquiryId: string, limit: number): Promise<OutboundReplyDelivery[]> {
    const rows = await this.db
      .select({
        messageId: m.id,
        outboxId: m.outboxId,
        sentByUserId: m.sentByUserId,
        createdAt: m.createdAt,
        body: m.body,
        outboxStatus: emailOutbox.status,
        template: emailOutbox.template,
        providerMessageId: emailOutbox.messageId,
        toEmailHash: emailOutbox.toEmailHash,
        snapshot: emailOutbox.toSnapshot,
        suppressionReason: emailSuppression.reason,
      })
      .from(m)
      .leftJoin(emailOutbox, eq(emailOutbox.id, m.outboxId))
      .leftJoin(emailSuppression, eq(emailSuppression.emailHash, emailOutbox.toEmailHash))
      .where(and(eq(m.enquiryId, enquiryId), eq(m.direction, "outbound")))
      .orderBy(desc(m.createdAt), desc(m.id))
      .limit(limit);

    const outboxIds = rows.flatMap((row) => (row.outboxId ? [row.outboxId] : []));
    const events =
      outboxIds.length === 0
        ? []
        : await this.db
            // One row per kind of report: a busy message (many opens) costs no more than a quiet one.
            .selectDistinct({ outboxId: emailEvent.outboxId, type: emailEvent.type })
            .from(emailEvent)
            .where(inArray(emailEvent.outboxId, outboxIds));
    const typesByOutbox = new Map<string, OutboundReplyDelivery["eventTypes"]>();
    for (const event of events) {
      if (!event.outboxId) continue;
      const types = typesByOutbox.get(event.outboxId) ?? [];
      types.push(event.type);
      typesByOutbox.set(event.outboxId, types);
    }

    return rows
      .map((row) => ({
        messageId: row.messageId,
        outboxId: row.outboxId,
        sentByUserId: row.sentByUserId,
        createdAt: row.createdAt,
        body: row.body,
        outboxStatus: row.outboxStatus,
        template: row.template,
        providerMessageId: row.providerMessageId,
        toEmailHash: row.toEmailHash,
        contentRetained: row.snapshot !== null,
        eventTypes: row.outboxId ? (typesByOutbox.get(row.outboxId) ?? []) : [],
        suppressionReason: row.suppressionReason,
      }))
      .reverse();
  }
}
