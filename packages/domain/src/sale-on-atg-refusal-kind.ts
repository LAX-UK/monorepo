import type { SaleOnAtgRefusalKind } from "@auction/types";
import type { SaleStaffStateFacts, StaffSalePhase, StaffSaleState } from "./sale-staff-state.js";

/** The refusal sentence that fits each phase of a sale ATG owns. */
const REFUSAL_OF_PHASE: Partial<Record<StaffSalePhase, SaleOnAtgRefusalKind>> = {
  upcoming: "upcoming",
  live: "live",
  closing: "live",
  bidding_closed: "bidding_closed",
  ended: "ended",
};

/**
 * Which refusal sentence applies to a sale, from the state staff see. Null when ATG does not own
 * the sale: nothing is refused for it. A change made on ATG wins over the phase, because that is
 * what staff must act on first; "not confirmed" never changes the sentence.
 */
export function saleOnAtgRefusalKindOf(
  state: StaffSaleState,
  facts: Pick<SaleStaffStateFacts, "atgRemoteMissingAt">,
): SaleOnAtgRefusalKind | null {
  if (state.runsOn !== "atg") return null;
  if (state.overlay === "changed_on_atg") {
    return facts.atgRemoteMissingAt != null ? "not_found" : "changed";
  }
  return REFUSAL_OF_PHASE[state.phase] ?? null;
}
