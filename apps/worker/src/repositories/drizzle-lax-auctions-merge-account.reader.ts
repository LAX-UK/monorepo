import { bidIdentityDirectory, projectorState } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import type {
  ILaxAuctionsMergeAccountReader,
  MergeAccountTimes,
} from "../interfaces/lax-auctions-merge-account.reader.js";
import type { ProjectorDbConnection } from "../interfaces/worker-db.types.js";

/** The projector whose progress says whether the directory has seen an event. */
export const BID_IDENTITY_DIRECTORY_CURSOR = "bid_identity_directory";

export class DrizzleLaxAuctionsMergeAccountReader implements ILaxAuctionsMergeAccountReader {
  constructor(private readonly db: ProjectorDbConnection) {}

  async read(subjectIds: readonly string[], eventId: number): Promise<MergeAccountTimes> {
    const rows = await this.db
      .select({
        subjectId: bidIdentityDirectory.subjectId,
        identityCreatedAt: bidIdentityDirectory.identityCreatedAt,
      })
      .from(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, [...subjectIds]));
    const [cursor] = await this.db
      .select({ last: projectorState.lastProcessedEventId })
      .from(projectorState)
      .where(eq(projectorState.projectorName, BID_IDENTITY_DIRECTORY_CURSOR));
    return {
      createdAt: new Map(rows.map((row) => [row.subjectId, row.identityCreatedAt])),
      directoryReachedEvent: (cursor?.last ?? 0) >= eventId,
    };
  }
}
