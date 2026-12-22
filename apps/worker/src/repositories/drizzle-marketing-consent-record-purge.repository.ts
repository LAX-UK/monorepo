import type { Database } from "@auction/db";
import { marketingConsentRecord } from "@auction/db/schema";
import { asc, inArray, lt } from "drizzle-orm";
import type { IMarketingConsentRecordPurgeRepository } from "../interfaces/marketing-consent-record-purge.repository.js";

/** Rows deleted per statement, so a large backlog never holds one long lock. */
export const CONSENT_RECORD_PURGE_BATCH_SIZE = 5000;

export class DrizzleMarketingConsentRecordPurgeRepository
  implements IMarketingConsentRecordPurgeRepository
{
  constructor(private readonly db: Database) {}

  async purgeCapturedBefore(capturedBefore: Date): Promise<number> {
    let total = 0;
    for (;;) {
      const deleted = await this.db
        .delete(marketingConsentRecord)
        .where(
          inArray(
            marketingConsentRecord.id,
            this.db
              .select({ id: marketingConsentRecord.id })
              .from(marketingConsentRecord)
              .where(lt(marketingConsentRecord.capturedAt, capturedBefore))
              .orderBy(asc(marketingConsentRecord.capturedAt))
              .limit(CONSENT_RECORD_PURGE_BATCH_SIZE),
          ),
        )
        .returning({ id: marketingConsentRecord.id });
      total += deleted.length;
      if (deleted.length < CONSENT_RECORD_PURGE_BATCH_SIZE) return total;
    }
  }
}
