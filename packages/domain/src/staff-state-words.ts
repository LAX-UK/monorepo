import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LotStatus } from "@auction/types";
import type { StaffLotPhase } from "./lot-staff-state.js";
import type { StaffSaleOverlay, StaffSalePhase, StaffSaleState } from "./sale-staff-state.js";

/**
 * The words staff read for a sale or lot state. The staff lists draw their badges from these and
 * the exports write them into the `state` column, so a file and the screen it came from never
 * disagree.
 */

export const STAFF_SALE_PHASE_LABEL: Record<StaffSalePhase, string> = {
  draft: "Draft",
  upcoming: "Upcoming",
  live: "Live",
  closing: "Closing",
  bidding_closed: "Bidding closed",
  ended: "Ended",
  cancelled: "Cancelled",
};

/** An overlay says the phase may no longer be true, so it takes the badge's place. */
export const STAFF_SALE_OVERLAY_LABEL: Record<StaffSaleOverlay, string> = {
  not_confirmed: "Not confirmed",
  changed_on_atg: "Changed on ATG",
};

/** The word on a sale's badge: the overlay when there is one, else the phase. */
export function staffSaleStateLabel(state: Pick<StaffSaleState, "phase" | "overlay">): string {
  return state.overlay
    ? STAFF_SALE_OVERLAY_LABEL[state.overlay]
    : STAFF_SALE_PHASE_LABEL[state.phase];
}

/** Where a sale runs, as staff name it. */
export const STAFF_SALE_RUNS_ON_LABEL: Record<StaffSaleState["runsOn"], string> = {
  lax: LAX_PRODUCT_NAMES.bid,
  atg: "ATG",
};

export const STAFF_LOT_PHASE_LABEL: Record<StaffLotPhase, string> = {
  upcoming: "Upcoming",
  live: "Live",
  closed: "Closed",
  sold: "Sold",
  not_sold: "Not sold",
};

/** Every lot status, so a new one fails to compile until it has a staff word. */
export const STAFF_LOT_STATUS_LABEL: Record<LotStatus, string> = {
  draft: "Draft",
  // The Sales word: a lot that has not started is Upcoming, as a sale is.
  scheduled: "Upcoming",
  active: "Live",
  ended: "Ended",
  cancelled: "Withdrawn",
  voided: "Voided",
};

/** The words for an ended lot that LAX ran, once the hammer has decided it. */
export const STAFF_LOT_OUTCOME_LABEL = { sold: "Sold", unsold: "Unsold" } as const;
