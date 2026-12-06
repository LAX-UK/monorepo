/** Whether a person is a live Bid client, as far as recording LAX Auctions use is concerned. */
export interface ILaxAuctionsSubjectReader {
  /**
   * True when the subject has a client profile and has not been retired by an account
   * merge. Unknown, staff-only and retired subjects are not recorded.
   */
  isRecordable(subjectId: string): Promise<boolean>;
}
