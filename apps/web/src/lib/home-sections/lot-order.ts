import { lotWasSold } from "@/lib/lot/lot-outcome";
import type { Lot } from "@auction/types";

function lotNumberOf(lot: Lot): number {
  return lot.lotNumber ?? Number.MAX_SAFE_INTEGER;
}

/** Photographs first, so a card row is not led by a blank mat. The sort is stable. */
export function photographedFirst(lots: readonly Lot[]): Lot[] {
  return [...lots].sort((a, b) => Number(b.images.length > 0) - Number(a.images.length > 0));
}

/**
 * The lots of a sale that is live or opening, in the order a catalogue reads: the lots staff
 * featured first (when there are enough to mean something), then by lot number.
 */
export function catalogueOrder(lots: readonly Lot[], featuredLotIds: readonly string[]): Lot[] {
  const byNumber = [...lots].sort((a, b) => lotNumberOf(a) - lotNumberOf(b));
  const featured = featuredLotIds.flatMap((id) => byNumber.find((lot) => lot.id === id) ?? []);
  const rest = byNumber.filter((lot) => !featured.includes(lot));
  return [...featured, ...photographedFirst(rest)];
}

export function hammer(lot: Lot): number {
  const price = Number.parseFloat(lot.currentPrice);
  return Number.isFinite(price) ? price : 0;
}

/** Sold lots, highest price first. Unsold and withdrawn lots are never shown as results. */
export function soldOrder(lots: readonly Lot[]): Lot[] {
  const sold = lots.filter((lot) => lot.status === "ended" && lotWasSold(lot));
  return photographedFirst([...sold].sort((a, b) => hammer(b) - hammer(a)));
}

/**
 * The past year's notable results: photographed sold lots (a card with no picture would be a
 * blank mat, so a lot without one is left out), highest hammer price first, with at
 * most `perDepartment` from one department (as `departmentOf` names it) while other departments
 * still have results. The lots over a department's share follow, so a caller that skips some
 * still has candidates.
 */
export function notableOrder(
  lots: readonly Lot[],
  perDepartment: number,
  departmentOf: (lot: Lot) => string,
): Lot[] {
  // `soldOrder` is already dearest first, and the filter keeps that order.
  const ranked = soldOrder(lots).filter((lot) => lot.images.length > 0);
  const taken = new Map<string, number>();
  const within: Lot[] = [];
  const over: Lot[] = [];
  for (const lot of ranked) {
    const department = departmentOf(lot);
    const count = taken.get(department) ?? 0;
    taken.set(department, count + 1);
    (count < perDepartment ? within : over).push(lot);
  }
  return [...within, ...over];
}
