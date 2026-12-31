import type { SaleStatus } from "@auction/types";

/** A sale's lots, and how many of them have been withdrawn. */
export type SaleLotTally = { total: number; withdrawn: number };

/** A withdrawn lot is stored as cancelled and shown to the public as withdrawn. */
const WITHDRAWN_LOT_STATUSES: ReadonlySet<string> = new Set(["cancelled", "withdrawn"]);

export function tallySaleLots(lots: readonly { status: string }[]): SaleLotTally {
  return {
    total: lots.length,
    withdrawn: lots.filter((lot) => WITHDRAWN_LOT_STATUSES.has(lot.status)).length,
  };
}

/** The lots a sale's public total counts: those in its catalogue that were not withdrawn. */
export function countableLotCount(catalogueCount: number, withdrawnCount: number): number {
  return Math.max(0, catalogueCount - withdrawnCount);
}

type SaleTiming = { status: SaleStatus; endTime: Date };

function isOver(sale: SaleTiming, now: Date): boolean {
  if (sale.status === "ended") return true;
  const published = sale.status === "scheduled" || sale.status === "active";
  return published && sale.endTime.getTime() <= now.getTime();
}

/**
 * The status the public is shown. A sale that is over with every one of its lots withdrawn did
 * not take place, so it reads as cancelled; every other sale reads as it is stored.
 */
export function publicSaleStatus(sale: SaleTiming, lots: SaleLotTally, now: Date): SaleStatus {
  const nothingWasOffered = lots.total > 0 && lots.withdrawn === lots.total;
  return nothingWasOffered && isOver(sale, now) ? "cancelled" : sale.status;
}
