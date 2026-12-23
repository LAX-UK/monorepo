import "server-only";

import { fetchHomeLots } from "@/components/sections/home/home-fetchers";
import type { SaleListRow } from "@/lib/sale-list-row";
import type { Lot } from "@auction/types";

/** The API's page limit: how many lots one read by id can return. */
const LOTS_PER_READ = 100;

type FeaturedReadRow = Pick<SaleListRow, "sale" | "lotCount">;

/**
 * Whether the first page of a sale's lots may leave a featured lot out. An ended or cancelled sale
 * is not led by its featured lots, and a sale whose lots all fit on that page cannot lose one.
 */
export function mayMissFeaturedLots(row: FeaturedReadRow, lotsPerPage: number): boolean {
  const { sale } = row;
  if (sale.status === "ended" || sale.status === "cancelled") return false;
  if (!sale.featuredLotIds?.length) return false;
  return row.lotCount > lotsPerPage;
}

/**
 * Adds a sale's featured lots to the lots read for it. A featured lot already read is not added
 * twice, and a lot that belongs to another sale is ignored, so a stale id cannot pull in a stranger.
 */
export function mergeFeaturedLots(
  saleId: string,
  lots: readonly Lot[],
  featured: readonly Lot[],
): Lot[] {
  const seen = new Set(lots.map((lot) => lot.id));
  const extra = featured.filter((lot) => lot.saleId === saleId && !seen.has(lot.id));
  return extra.length > 0 ? [...lots, ...extra] : [...lots];
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** What the by-id read returned, and the sales whose featured lots could not be read. */
export type FeaturedLotsRead = {
  lots: Lot[];
  /** Sales that have a featured lot in a batch that failed to read. Their lots are unchecked. */
  failedSaleIds: Set<string>;
};

/**
 * The featured lots of the sales whose first page may not hold them, read by id in one request
 * for all those sales (a second only past 100 ids). A lot the public cannot see is not returned,
 * so it is not found here either. Each batch stands alone: a failed batch is logged and its
 * sales are reported in `failedSaleIds`, while the lots of the batches that succeeded are kept.
 */
export async function readFeaturedLots(
  rows: readonly FeaturedReadRow[],
  lotsPerPage: number,
): Promise<FeaturedLotsRead> {
  const wanted = rows.filter((row) => mayMissFeaturedLots(row, lotsPerPage));
  const ids = [...new Set(wanted.flatMap((row) => row.sale.featuredLotIds ?? []))].sort();
  const result: FeaturedLotsRead = { lots: [], failedSaleIds: new Set() };
  if (ids.length === 0) return result;
  const batches = chunk(ids, LOTS_PER_READ);
  const settled = await Promise.allSettled(
    batches.map((batch) => fetchHomeLots({ ids: batch, limit: LOTS_PER_READ })),
  );
  settled.forEach((outcome, index) => {
    if (outcome.status === "fulfilled") {
      result.lots.push(...outcome.value);
      return;
    }
    console.error("[readFeaturedLots] featured lots load failed", outcome.reason);
    const failed = new Set(batches[index]);
    for (const row of wanted) {
      if (row.sale.featuredLotIds?.some((id) => failed.has(id))) {
        result.failedSaleIds.add(row.sale.id);
      }
    }
  });
  return result;
}
