import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { catalogueOrder } from "@/lib/home-sections/lot-order";
import { isPreviewableLot } from "@/lib/home-sections/previewable-lot";
import type { Lot, Sale } from "@auction/types";

/** A sale and the lots read for it. The caller orders the sales: closing or opening soonest first. */
export type LotPoolSale = { sale: Sale; lots: readonly Lot[] };

export type LotPoolInput = {
  sales: readonly LotPoolSale[];
  /** Lots the cover and the hang already took: each lot appears once on the page. */
  claimed: ReadonlySet<string>;
  /** Names a lot's department (`departmentKeyOf`), so the cap counts departments, not categories. */
  departmentOf: (lot: Lot) => string;
};

/**
 * Takes one lot from each queue in turn, round after round, until `limit` lots are taken or the
 * queues are empty. A lot whose department already has `perDepartment` lots is passed over while
 * any queue still holds a lot of a department under its share. Once none does, the cap gives way
 * and each turn takes the lot from the department with the fewest lots so far, so two
 * departments left over share the rest evenly.
 */
function takeInTurn(
  queues: Lot[][],
  limit: number,
  perDepartment: number,
  departmentOf: (lot: Lot) => string,
): Lot[] {
  const taken: Lot[] = [];
  const takenFrom = (lot: Lot) =>
    taken.filter((other) => departmentOf(other) === departmentOf(lot)).length;
  const underShare = (lot: Lot) => takenFrom(lot) < perDepartment;
  const fewestSoFar = (queue: readonly Lot[]) =>
    queue.reduce(
      (best, lot, index) => (takenFrom(lot) < takenFrom(queue[best] as Lot) ? index : best),
      0,
    );
  while (taken.length < limit && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      if (taken.length >= limit) break;
      const someoneUnderShare = queues.some((other) => other.some(underShare));
      const index = someoneUnderShare ? queue.findIndex(underShare) : fewestSoFar(queue);
      const [lot] = index < 0 ? [] : queue.splice(index, 1);
      if (lot) taken.push(lot);
    }
  }
  return taken;
}

/**
 * The lots of the home page's lots section, drawn from several sales: one lot from each sale in
 * turn (catalogue order within a sale), at most three from one department while other
 * departments still have lots to give, only lots a card may preview that no earlier section
 * took. It shows whole rows of four, at most eight; under four it is empty, never half a row.
 */
export function pickLotPool({ sales, claimed, departmentOf }: LotPoolInput): Lot[] {
  const { max, min, row, perDepartment } = HOME_SECTION_LIMITS.lotPool;
  const queues = sales.map(({ sale, lots }) =>
    catalogueOrder(
      lots.filter((lot) => isPreviewableLot(lot, sale) && !claimed.has(lot.id)),
      sale.featuredLotIds ?? [],
    ),
  );
  const taken = takeInTurn(queues, max, perDepartment, departmentOf);
  const whole = Math.floor(taken.length / row) * row;
  return whole >= min ? taken.slice(0, whole) : [];
}
