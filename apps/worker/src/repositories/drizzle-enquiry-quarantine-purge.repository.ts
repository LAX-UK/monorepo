import type { Database } from "@auction/db";
import { enquiryInboundQuarantine, marketingEnquiryReplyDraft } from "@auction/db/schema";
import { and, inArray, lte } from "drizzle-orm";

/** An unsent reply draft is kept this long after it was last saved. */
export const REPLY_DRAFT_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;
import type { IEnquiryQuarantinePurgeRepository } from "../interfaces/enquiry-quarantine-purge.repository.js";

export class DrizzleEnquiryQuarantinePurgeRepository implements IEnquiryQuarantinePurgeRepository {
  constructor(private readonly db: Database) {}

  async purgeDue(now: Date, batchSize: number): Promise<{ deleted: number; batchCount: number }> {
    const rows = await this.db
      .select({ id: enquiryInboundQuarantine.id })
      .from(enquiryInboundQuarantine)
      .where(lte(enquiryInboundQuarantine.purgeAt, now))
      .orderBy(enquiryInboundQuarantine.purgeAt)
      .limit(batchSize);
    if (rows.length === 0) return { deleted: 0, batchCount: 0 };

    // A row a concurrent run already deleted is simply not returned: the purge is idempotent.
    const removed = await this.db
      .delete(enquiryInboundQuarantine)
      .where(
        inArray(
          enquiryInboundQuarantine.id,
          rows.map((row) => row.id),
        ),
      )
      .returning({ id: enquiryInboundQuarantine.id });
    return { deleted: removed.length, batchCount: rows.length };
  }

  async purgeStaleReplyDrafts(
    now: Date,
    batchSize: number,
  ): Promise<{ deleted: number; batchCount: number }> {
    const cutoff = new Date(now.getTime() - REPLY_DRAFT_RETENTION_DAYS * DAY_MS);
    const rows = await this.db
      .select({ id: marketingEnquiryReplyDraft.id })
      .from(marketingEnquiryReplyDraft)
      .where(lte(marketingEnquiryReplyDraft.updatedAt, cutoff))
      .orderBy(marketingEnquiryReplyDraft.updatedAt)
      .limit(batchSize);
    if (rows.length === 0) return { deleted: 0, batchCount: 0 };

    // Only drafts still stale are deleted: one saved again since the pick is kept.
    const removed = await this.db
      .delete(marketingEnquiryReplyDraft)
      .where(
        and(
          inArray(
            marketingEnquiryReplyDraft.id,
            rows.map((row) => row.id),
          ),
          lte(marketingEnquiryReplyDraft.updatedAt, cutoff),
        ),
      )
      .returning({ id: marketingEnquiryReplyDraft.id });
    return { deleted: removed.length, batchCount: rows.length };
  }
}
