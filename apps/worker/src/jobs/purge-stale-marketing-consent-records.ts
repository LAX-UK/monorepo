import type { Logger } from "pino";
import type { IMarketingConsentRecordPurgeRepository } from "../interfaces/marketing-consent-record-purge.repository.js";

/** Counted from when the record was captured, used or not: the 30-day send window plus time to answer questions. */
export const CONSENT_RECORD_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export async function purgeStaleMarketingConsentRecords(input: {
  marketingConsentRecordPurgeRepo: IMarketingConsentRecordPurgeRepository;
  log: Logger;
}): Promise<number> {
  const capturedBefore = new Date(Date.now() - CONSENT_RECORD_RETENTION_MS);
  const count = await input.marketingConsentRecordPurgeRepo.purgeCapturedBefore(capturedBefore);
  if (count > 0) {
    input.log.info({ count, capturedBefore }, "purged stale marketing consent records");
  }
  return count;
}
