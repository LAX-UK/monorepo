import type { LaxAuctionsUse } from "@auction/domain";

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
}
