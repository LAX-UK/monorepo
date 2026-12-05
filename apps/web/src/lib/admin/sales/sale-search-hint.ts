import { staffSaleStateOf } from "@/lib/admin/sales/sale-staff-state-of";
import { type SaleStaffRead, staffSaleStateLabel } from "@auction/domain";
import type { SaleStatus } from "@auction/types";

/** What a sale search result carries: the sale as LAX stores it and, for staff, the state facts. */
export type SaleSearchRow = {
  sale: {
    status: SaleStatus;
    startTime: string;
    endTime?: string | null | undefined;
  };
  staff?: SaleStaffRead | undefined;
};

/**
 * The line under a sale in global search: "Sale · Live" and, for a sale ATG runs, "Sale · Live on
 * ATG". The state words are the Sales list's own, so a sale reads the same everywhere.
 */
export function saleSearchHint(row: SaleSearchRow, now: Date): string {
  const { state } = staffSaleStateOf(
    row.staff,
    {
      status: row.sale.status,
      startTimeIso: row.sale.startTime,
      endTimeIso: row.sale.endTime ?? null,
    },
    now,
  );
  const label = staffSaleStateLabel(state);
  return state.runsOn === "atg" ? `Sale · ${label} on ATG` : `Sale · ${label}`;
}
