export interface IMarketingConsentRecordPurgeRepository {
  /** Deletes every record captured before the cut-off, used or not. Returns how many went. */
  purgeCapturedBefore(capturedBefore: Date): Promise<number>;
}
