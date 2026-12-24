import type { Database } from "@auction/db";
import { marketingEnquiryReplyDraft, user } from "@auction/db/schema";
import { and, desc, eq, gte, ne } from "drizzle-orm";
import type {
  IEnquiryReplyDraftRepository,
  ReplyDraftPresence,
  ReplyDraftRecord,
} from "../interfaces/enquiry-reply-draft.repository.js";

const d = marketingEnquiryReplyDraft;

export class DrizzleEnquiryReplyDraftRepository implements IEnquiryReplyDraftRepository {
  constructor(private readonly db: Database) {}

  async find(enquiryId: string, userId: string): Promise<ReplyDraftRecord | null> {
    const [row] = await this.db
      .select({ body: d.body, updatedAt: d.updatedAt })
      .from(d)
      .where(and(eq(d.enquiryId, enquiryId), eq(d.userId, userId)))
      .limit(1);
    return row ?? null;
  }

  async save(enquiryId: string, userId: string, body: string, at: Date): Promise<ReplyDraftRecord> {
    const [row] = await this.db
      .insert(d)
      .values({ enquiryId, userId, body, updatedAt: at })
      .onConflictDoUpdate({ target: [d.enquiryId, d.userId], set: { body, updatedAt: at } })
      .returning({ body: d.body, updatedAt: d.updatedAt });
    return row as ReplyDraftRecord;
  }

  async remove(enquiryId: string, userId: string): Promise<void> {
    await this.db.delete(d).where(and(eq(d.enquiryId, enquiryId), eq(d.userId, userId)));
  }

  async listOthers(
    enquiryId: string,
    exceptUserId: string,
    since: Date,
  ): Promise<ReplyDraftPresence[]> {
    return this.db
      .select({ userId: d.userId, name: user.name, updatedAt: d.updatedAt })
      .from(d)
      .innerJoin(user, eq(user.id, d.userId))
      .where(and(eq(d.enquiryId, enquiryId), ne(d.userId, exceptUserId), gte(d.updatedAt, since)))
      .orderBy(desc(d.updatedAt));
  }
}
