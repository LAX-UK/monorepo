import type { Database } from "@auction/db";
import { bidUserProfile } from "@auction/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import type { ILaxAuctionsSubjectReader } from "../interfaces/lax-auctions-subject.reader.js";

export class DrizzleLaxAuctionsSubjectReader implements ILaxAuctionsSubjectReader {
  constructor(private readonly db: Database) {}

  async isRecordable(subjectId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ userId: bidUserProfile.userId })
      .from(bidUserProfile)
      .where(
        and(
          eq(bidUserProfile.userId, subjectId),
          eq(bidUserProfile.role, "client"),
          isNull(bidUserProfile.mergedIntoSubjectId),
        ),
      )
      .limit(1);
    return row !== undefined;
  }
}
