export type MergeAccountTimes = {
  /** When each account was created, for those the identity directory still holds. */
  createdAt: ReadonlyMap<string, Date>;
  /**
   * Whether the identity directory has applied the merge event. If it has, an account missing
   * from `createdAt` was erased; if not, it may only not have been copied yet.
   */
  directoryReachedEvent: boolean;
};

/** Reads when accounts were created, from Bid's copy of the identity directory. */
export interface ILaxAuctionsMergeAccountReader {
  read(subjectIds: readonly string[], eventId: number): Promise<MergeAccountTimes>;
}
