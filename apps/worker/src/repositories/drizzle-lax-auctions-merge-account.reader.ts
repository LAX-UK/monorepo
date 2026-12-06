import { bidIdentityDirectory, projectorState } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import type {
  ILaxAuctionsMergeAccountReader,
  MergeAccountTimes,
} from "../interfaces/lax-auctions-merge-account.reader.js";
import type { ProjectorDbConnection } from "../interfaces/worker-db.types.js";
import { BID_IDENTITY_DIRECTORY_PROJECTOR } from "../projectors/bid-identity-directory.js";

export class DrizzleLaxAuctionsMergeAccountReader implements ILaxAuctionsMergeAccountReader {
  constructor(private readonly db: ProjectorDbConnection) {}

  async read(subjectIds: readonly string[], eventId: number): Promise<MergeAccountTimes> {
    // The directory's progress is read first: whatever it has applied by then is in the rows read
    // next, so "reached the event" never claims more than the rows show.
    const [cursor] = await this.db
      .select({ last: projectorState.lastProcessedEventId })
      .from(projectorState)
      .where(eq(projectorState.projectorName, BID_IDENTITY_DIRECTORY_PROJECTOR));
    const rows = await this.db
      .select({
        subjectId: bidIdentityDirectory.subjectId,
        identityCreatedAt: bidIdentityDirectory.identityCreatedAt,
      })
      .from(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, [...subjectIds]));
    return {
      createdAt: new Map(rows.map((row) => [row.subjectId, row.identityCreatedAt])),
      directoryReachedEvent: (cursor?.last ?? 0) >= eventId,
    };
  }
}
