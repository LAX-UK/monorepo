import type { IAdminManualReviewPaymentEnrichmentReader } from "@auction/persistence/interfaces";
import type { IAdminManualReviewPaymentReader } from "@auction/persistence/interfaces";
import type { AdminManualReviewPaymentRow } from "../../admin/admin-route-dtos.js";
import type { IAdminManualReviewPaymentQueryService } from "../interfaces/admin-routes.js";

export class AdminManualReviewPaymentQueryService implements IAdminManualReviewPaymentQueryService {
  constructor(
    private readonly reader: IAdminManualReviewPaymentReader,
    private readonly enrichmentReader: IAdminManualReviewPaymentEnrichmentReader,
    /** Whether a total in pounds is above what one online payment takes. */
    private readonly exceedsOnlineLimit: (amount: string) => boolean = () => false,
  ) {}

  async listManualReviewPayments(): Promise<AdminManualReviewPaymentRow[]> {
    const rows = await this.reader.listManualReviewPaymentRows();
    const enriched = await this.enrichmentReader.enrich(rows);
    return enriched.map((row) => ({
      ...row,
      overOnlineLimit: this.exceedsOnlineLimit(row.amount),
    }));
  }

  countManualReviewPayments(): Promise<number> {
    return this.reader.countManualReviewPayments();
  }
}
