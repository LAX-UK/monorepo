import { lotWasSold } from "@/lib/lot/lot-outcome";
import { formatStaffMoney } from "@auction/staff-ui";
import type { Lot } from "@auction/types";

export type SaleLotRow = {
  id: string;
  lot: Lot;
  lotNumber: number | null;
  title: string;
  thumbnailUrl: string | null;
  endsAt: Date;
  /** Major-unit prices converted to pence, null when there is none. */
  estimate: { low: number; high: number } | null;
  reserve: number | null;
  /** The bid to date, or the hammer once sold; null when bidding has not started or never will. */
  current: number | null;
  unsold: boolean;
};

/** "£4,000", as the lists show estimates: whole pounds when there are no pence. */
export function wholePounds(pence: number): string {
  return formatStaffMoney(pence).replace(/\.00$/, "");
}

function minor(major: string | null | undefined): number | null {
  if (major === null || major === undefined || major === "") return null;
  const value = Number.parseFloat(major);
  return Number.isNaN(value) ? null : Math.round(value * 100);
}

export function toRow(lot: Lot): SaleLotRow {
  const estimate = lot.marketingDetails?.estimate;
  const low = minor(estimate?.low);
  const high = minor(estimate?.high);
  const sold = lot.status === "ended" && lotWasSold(lot);
  const bidding = lot.status === "active" || sold;
  const current = minor(lot.currentPrice);
  return {
    id: lot.id,
    lot,
    lotNumber: lot.lotNumber,
    title: lot.title,
    thumbnailUrl: lot.images[0] ?? null,
    endsAt: lot.endTime,
    estimate: low !== null && high !== null ? { low, high } : null,
    reserve: minor(lot.reservePrice),
    current: bidding && current !== null && current > 0 ? current : null,
    unsold: lot.status === "ended" && !lotWasSold(lot),
  };
}
