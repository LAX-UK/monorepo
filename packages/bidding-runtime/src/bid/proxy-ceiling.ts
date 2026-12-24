import { parseMoneyToMinorUnits } from "@auction/validators";
import type { BidderCeilingState } from "./proxy-auto-bid.resolver.js";

/**
 * Treats every standing maximum above the lot's bid ceiling as if it were the ceiling, so the
 * proxy stops where its maximum "ran out" and the rival keeps the lead. Only the figure used to
 * rank and settle changes; the stored maximum is left as the bidder set it, so a staff member who
 * later raises the ceiling gives the bidder their full maximum back. With no ceiling, nothing
 * changes.
 */
export function clampStatesToCeiling(
  states: BidderCeilingState[],
  ceiling: string | null,
): BidderCeilingState[] {
  if (ceiling === null) return states;
  const limit = parseMoneyToMinorUnits(ceiling);
  return states.map((state) =>
    parseMoneyToMinorUnits(state.ceiling) > limit ? { ...state, ceiling } : state,
  );
}
