import type { Database } from "@auction/db";
import { artistProfile, category, lot, sale, saleCategories } from "@auction/db/schema";
import { departmentBySlug, lotAcceptsEnquiry, majorToMinorUnits } from "@auction/domain";
import { asc, eq } from "drizzle-orm";
import type { EnquirableLot, IEnquirableLotReader } from "../interfaces/enquirable-lot.reader.js";
import { lotResultPendingSql } from "../lib/lot-result-pending.sql.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The estimate the lot page shows, as minor units; absent or malformed means no estimate. */
function estimateOf(details: Record<string, unknown>) {
  const estimate = details.estimate as
    | { low?: unknown; high?: unknown; currency?: unknown }
    | undefined;
  const low = majorToMinorUnits(typeof estimate?.low === "string" ? estimate.low : null);
  const high = majorToMinorUnits(typeof estimate?.high === "string" ? estimate.high : null);
  const currency =
    typeof estimate?.currency === "string" && /^[A-Z]{3}$/.test(estimate.currency)
      ? estimate.currency
      : null;
  if (low === null || high === null || currency === null || high < low) {
    return { low: null, high: null, currency: null };
  }
  return { low, high, currency };
}

export class DrizzleEnquirableLotReader implements IEnquirableLotReader {
  constructor(private readonly db: Database) {}

  async findEnquirable(lotId: string): Promise<EnquirableLot | null> {
    if (!UUID.test(lotId)) return null;
    const [row] = await this.db
      .select({
        id: lot.id,
        lotNumber: lot.lotNumber,
        title: lot.title,
        images: lot.images,
        status: lot.status,
        winnerId: lot.winnerId,
        buyerLegalEntityId: lot.buyerLegalEntityId,
        lotDeletedAt: lot.deletedAt,
        marketingDetails: lot.marketingDetails,
        resultPending: lotResultPendingSql(),
        saleId: sale.id,
        saleTitle: sale.title,
        saleStatus: sale.status,
        saleIsTest: sale.isTest,
        saleDeletedAt: sale.deletedAt,
        artistName: artistProfile.displayName,
      })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .leftJoin(artistProfile, eq(artistProfile.id, lot.artistId))
      .where(eq(lot.id, lotId))
      .limit(1);
    if (!row || !row.saleId || row.saleTitle === null) return null;

    const eligible = lotAcceptsEnquiry({
      lotStatus: row.status,
      hasWinner: row.winnerId !== null || row.buyerLegalEntityId !== null,
      resultPending: row.resultPending === true,
      lotDeleted: row.lotDeletedAt !== null,
      saleStatus: row.saleStatus,
      saleIsTest: row.saleIsTest === true,
      saleDeleted: row.saleDeletedAt !== null,
    });
    if (!eligible) return null;

    const estimate = estimateOf(row.marketingDetails);
    return {
      lotId: row.id,
      departmentSlug: await this.departmentOf(row.saleId),
      snapshot: {
        lotNumber: row.lotNumber,
        title: row.title,
        artistName: row.artistName,
        saleId: row.saleId,
        saleTitle: row.saleTitle,
        estimateLowMinor: estimate.low,
        estimateHighMinor: estimate.high,
        estimateCurrency: estimate.currency,
        picturePath: row.images[0] ?? null,
      },
    };
  }

  /** The sale's first category that is one of the public departments. */
  private async departmentOf(saleId: string): Promise<string | null> {
    const rows = await this.db
      .select({ slug: category.slug })
      .from(saleCategories)
      .innerJoin(category, eq(category.id, saleCategories.categoryId))
      .where(eq(saleCategories.saleId, saleId))
      .orderBy(asc(saleCategories.sortOrder), asc(category.slug));
    return rows.find((r) => departmentBySlug(r.slug) !== undefined)?.slug ?? null;
  }
}
