import { decideBidAmount, numberToMoneyString, parseMoneyToMinorUnits } from "@auction/domain";
import type { IBidCeilingReader } from "@auction/persistence/interfaces";
import type { BidError } from "../bid-error.js";
import { type BidAmountLot, bidAmountFactsFor } from "./bid-amount-facts.js";
import { ceilingRefusal } from "./bid-amount-guard.js";

/**
 * Checks a telephone booking's authorized maximum against the effective ceiling of the lots it
 * can be used on. A booking limit commits no bid, so only the ceiling applies (no confirm).
 *
 * The limit covers every lot in `lots`, so it is refused only when no lot among them could take
 * it: the lot with the highest ceiling decides. A lot with a higher ceiling can still take a bid
 * at that amount, and a lot with a lower one refuses the bid itself later, as it does today.
 *
 * Takes the ceilings from the same reader and decision as a bid (`effectiveCeiling` through the
 * reader, `decideBidAmount` here). Returns the refusal, or `null` when the amount may stand. Pass
 * `conn` to read inside a transaction that holds the booking row or a lot lock.
 */
export async function checkBookingLimitCeiling(
  ceilings: Pick<IBidCeilingReader, "forLots">,
  input: { lots: readonly BidAmountLot[]; amount: number; conn?: unknown },
): Promise<BidError | null> {
  if (input.lots.length === 0) return null;
  const byLot = await ceilings.forLots(
    input.lots.map((lot) => lot.id),
    input.conn,
  );
  const committed = numberToMoneyString(input.amount);
  let highest: { lot: BidAmountLot; ceiling: string } | null = null;
  for (const lot of input.lots) {
    const ceiling = byLot.get(lot.id);
    if (ceiling === undefined) continue;
    if (!highest || parseMoneyToMinorUnits(ceiling) > parseMoneyToMinorUnits(highest.ceiling)) {
      highest = { lot, ceiling };
    }
  }
  if (!highest) return null;
  // The estimate only feeds the large-bid confirm, which a booking limit never needs.
  const built = bidAmountFactsFor({
    lot: { ...highest.lot, marketingDetails: {} },
    committed,
    ceiling: highest.ceiling,
  });
  if (!built.ok) return null;
  const decision = decideBidAmount(built.facts);
  if (decision.kind === "above_ceiling") return ceilingRefusal(decision);
  // The lot's next bid is above the ceiling, but the amount itself may still be within it.
  if (
    decision.kind === "lot_at_ceiling" &&
    parseMoneyToMinorUnits(committed) > parseMoneyToMinorUnits(decision.ceiling)
  ) {
    return ceilingRefusal({ kind: "above_ceiling", ceiling: decision.ceiling, maxAllowed: null });
  }
  return null;
}
