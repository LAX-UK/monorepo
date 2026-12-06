import type { LaxAuctionsUse } from "@auction/domain";

/** What a merge of two accounts needs to fold their records. */
export type LaxAuctionsMerge = {
  survivingSubjectId: string;
  retiredSubjectId: string;
  /**
   * When each account was created. Called once, after both rows are locked and only if the retired
   * account has a record. It may throw to have the merge retried later. Null means the times are
   * gone for good (an account was erased), so the retired record is dropped without a fold.
   */
  resolveCreatedAt(): Promise<{ surviving: Date; retired: Date } | null>;
};

/** Bid's record of a person's use of LAX Auctions. Keyed by the Identity subject id. */
export interface ILaxAuctionsUseRepository {
  /**
   * Records an issued sign-in at `at`: first keeps the earliest time and last the latest, whatever
   * order the calls arrive in. Safe to repeat and to run concurrently for one subject.
   */
  recordSignIn(subjectId: string, at: Date): Promise<void>;
  /** Records when the account was created during a LAX Auctions sign-in. Set once, never moves. */
  recordJoined(subjectId: string, joinedAt: Date): Promise<void>;
  /** The record, or null when the person has none. */
  find(subjectId: string): Promise<LaxAuctionsUse | null>;
  /**
   * Folds the retired account's record into the surviving one's and removes the retired row, as
   * one unit that locks both rows. Does nothing when the retired account has no record, which is
   * also what a replay of a merge that was already applied finds.
   */
  foldMerged(merge: LaxAuctionsMerge): Promise<void>;
  /** Removes the person's record. Safe to repeat. */
  deleteForSubject(subjectId: string): Promise<void>;
}
