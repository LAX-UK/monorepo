/** Deletes the enquiry data that is kept for a fixed time: held inbound mail and unsent reply drafts. */
export interface IEnquiryQuarantinePurgeRepository {
  /**
   * Deletes up to `batchSize` held messages whose `purge_at` is at or before `now`, whatever their
   * review status. Returns how many were deleted and how many were picked for this batch.
   */
  purgeDue(now: Date, batchSize: number): Promise<{ deleted: number; batchCount: number }>;
  /**
   * Deletes up to `batchSize` unsent staff reply drafts last saved 30 days or more before `now`.
   * Returns how many were deleted and how many were picked for this batch.
   */
  purgeStaleReplyDrafts(
    now: Date,
    batchSize: number,
  ): Promise<{ deleted: number; batchCount: number }>;
}
