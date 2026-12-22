import type { Database } from "@auction/db";
import { marketingConsentRecord } from "@auction/db/schema";
import { lt } from "drizzle-orm";
import type { IMarketingConsentRecordPurgeRepository } from "../interfaces/marketing-consent-record-purge.repository.js";

export class DrizzleMarketingConsentRecordPurgeRepository
  implements IMarketingConsentRecordPurgeRepository
{
  constructor(private readonly db: Database) {}

  async purgeCapturedBefore(capturedBefore: Date): Promise<number> {
    const deleted = await this.db
      .delete(marketingConsentRecord)
      .where(lt(marketingConsentRecord.capturedAt, capturedBefore))
      .returning({ id: marketingConsentRecord.id });
    return deleted.length;
  }
}
