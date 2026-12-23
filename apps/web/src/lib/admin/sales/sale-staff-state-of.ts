import { staffSaleStateStatus } from "@/lib/admin/staff-kit-status";
import {
  type SaleStaffRead,
  type SaleStaffStateFacts,
  type StaffSaleState,
  saleStaffState,
} from "@auction/domain";
import type { StatusPresentation } from "@auction/staff-ui";
import type { Sale, SaleStatus } from "@auction/types";
import { toRequiredIsoString } from "@auction/validators";

export type StoredSale = {
  status: SaleStatus;
  startTimeIso: string;
  endTimeIso: string | null;
};

/** What LAX stores of a sale's status and times, as ISO instants. */
export function storedSaleOf(sale: Pick<Sale, "status" | "startTime" | "endTime">): StoredSale {
  return {
    status: sale.status,
    startTimeIso: toRequiredIsoString(sale.startTime),
    endTimeIso: sale.endTime ? toRequiredIsoString(sale.endTime) : null,
  };
}

/**
 * The state staff see for a sale record (the sale page's loaders each need it), so none of them
 * re-derives the stored times.
 */
export function staffStateOfSale(
  bundle: {
    sale: Pick<Sale, "status" | "startTime" | "endTime">;
    staff?: SaleStaffRead | undefined;
  },
  now: Date,
) {
  return staffSaleStateOf(bundle.staff, storedSaleOf(bundle.sale), now);
}

/**
 * The state staff see for a sale, from the one rule. A sale the API sent no facts for is read as
 * LAX stores it. The Sales list and the sale page header both call this, so they always agree.
 */
export function staffSaleStateOf(
  read: SaleStaffRead | undefined,
  stored: StoredSale,
  now: Date,
): { facts: SaleStaffStateFacts; state: StaffSaleState } {
  const facts: SaleStaffStateFacts = read?.state ?? {
    status: stored.status,
    startTime: stored.startTimeIso,
    endTime: stored.endTimeIso ?? stored.startTimeIso,
    atgSyncEnabled: true,
  };
  return { facts, state: saleStaffState(facts, now) };
}

/** The status badge for a sale's header. */
export function saleHeaderStatus(
  read: SaleStaffRead | undefined,
  stored: StoredSale,
  now: Date,
): StatusPresentation {
  return staffSaleStateStatus(staffSaleStateOf(read, stored, now).state);
}
