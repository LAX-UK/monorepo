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

/** One lot taken, and which queue (sale) it came from. */
type Taken = {
  lot: Lot;
  /** Index of the sale in `LotPoolInput.sales`. */
  queueIndex: number;
  /** Earlier lots in its queue were passed over for the department cap. */
  passedOver: boolean;
};

/**
 * Takes one lot from each queue in turn, round after round, until `limit` lots are taken or the
 * queues are empty. A lot whose department already has `perDepartment` lots is passed over while
 * any queue still holds a lot of a department under its share. Once none does, the cap gives way
 * and each turn takes the lot from the department with the fewest lots so far, so two
 * departments left over share the rest evenly. The queues keep the lots not taken.
 */
function takeInTurn(
  queues: Lot[][],
  limit: number,
  perDepartment: number,
  departmentOf: (lot: Lot) => string,
): Taken[] {
  const taken: Taken[] = [];
  const takenFrom = (lot: Lot) =>
    taken.filter((other) => departmentOf(other.lot) === departmentOf(lot)).length;
  const underShare = (lot: Lot) => takenFrom(lot) < perDepartment;
  const fewestSoFar = (queue: readonly Lot[]) =>
    queue.reduce(
      (best, lot, index) => (takenFrom(lot) < takenFrom(queue[best] as Lot) ? index : best),
      0,
    );
  while (taken.length < limit && queues.some((queue) => queue.length > 0)) {
    for (const [queueIndex, queue] of queues.entries()) {
      if (taken.length >= limit) break;
      const someoneUnderShare = queues.some((other) => other.some(underShare));
      const index = someoneUnderShare ? queue.findIndex(underShare) : fewestSoFar(queue);
      const [lot] = index < 0 ? [] : queue.splice(index, 1);
      if (lot) taken.push({ lot, queueIndex, passedOver: index > 0 });
    }
  }
  return taken;
}

/** Why the pool took a lot. */
export type LotPoolTake = {
  saleId: string;
  /** Where the lot stands in the sale's featured list, from 1; absent when it is not featured. */
  featuredRank?: number | undefined;
  /** Earlier lots in the sale's queue were passed over so this one could balance departments. */
  passedOverForBalance: boolean;
};

/** A featured lot the pool could have shown but did not take, and why. */
export type LotPoolLeftOut = {
  saleId: string;
  lotId: string;
  featuredRank: number;
  reason:
    | { kind: "departmentCap"; department: string }
    | { kind: "rowTrim" }
    | { kind: "belowMinimum" }
    | { kind: "notReached" };
};

export type LotPoolTrace = {
  /** For each lot the pool returned, why it was taken. */
  taken: ReadonlyMap<string, LotPoolTake>;
  /** Eligible featured lots that were not taken. */
  leftOut: readonly LotPoolLeftOut[];
};

export type TracedLotPool = { lots: Lot[]; trace: LotPoolTrace };

function featuredRankOf(sale: Sale, lotId: string): number | undefined {
  const index = (sale.featuredLotIds ?? []).indexOf(lotId);
  return index < 0 ? undefined : index + 1;
}

/**
 * The lots of the home page's lots section, drawn from several sales: one lot from each sale in
 * turn (catalogue order within a sale), at most three from one department while other
 * departments still have lots to give, only lots a card may preview that no earlier section
 * took. It shows whole rows of four, at most eight; under four it is empty, never half a row.
 * The trace says why each lot was taken, from the same pick.
 */
export function pickLotPoolTraced({ sales, claimed, departmentOf }: LotPoolInput): TracedLotPool {
  const { max, min, row, perDepartment } = HOME_SECTION_LIMITS.lotPool;
  const queues = sales.map(({ sale, lots }) =>
    catalogueOrder(
      lots.filter((lot) => isPreviewableLot(lot, sale) && !claimed.has(lot.id)),
      sale.featuredLotIds ?? [],
    ),
  );
  const taken = takeInTurn(queues, max, perDepartment, departmentOf);
  const whole = Math.floor(taken.length / row) * row;
  const belowMinimum = whole < min;
  const kept = belowMinimum ? [] : taken.slice(0, whole);
  return {
    lots: kept.map(({ lot }) => lot),
    trace: explainLotPool({ sales, taken, kept, remaining: queues, belowMinimum, departmentOf }),
  };
}

type LotPoolPick = {
  sales: readonly LotPoolSale[];
  /** Every lot taken in turn, before the section was cut to whole rows. */
  taken: readonly Taken[];
  /** The lots the section shows. */
  kept: readonly Taken[];
  /** The queues after the picking: the lots nobody took. */
  remaining: readonly (readonly Lot[])[];
  /** Too few lots were taken to make a row, so the section is empty. */
  belowMinimum: boolean;
  departmentOf: (lot: Lot) => string;
};

/** Says why the pool took each lot it shows, and why it left out each eligible featured lot. */
function explainLotPool({
  sales,
  taken,
  kept,
  remaining,
  belowMinimum,
  departmentOf,
}: LotPoolPick): LotPoolTrace {
  const { perDepartment } = HOME_SECTION_LIMITS.lotPool;
  const takes = new Map<string, LotPoolTake>();
  for (const { lot, queueIndex, passedOver } of kept) {
    const { sale } = sales[queueIndex] as LotPoolSale;
    takes.set(lot.id, {
      saleId: sale.id,
      featuredRank: featuredRankOf(sale, lot.id),
      passedOverForBalance: passedOver,
    });
  }
  const shownFromDepartment = (department: string) =>
    kept.filter(({ lot }) => departmentOf(lot) === department).length;
  const leftOutOf = (lot: Lot, queueIndex: number, wasTaken: boolean): LotPoolLeftOut[] => {
    const { sale } = sales[queueIndex] as LotPoolSale;
    const featuredRank = featuredRankOf(sale, lot.id);
    if (featuredRank === undefined) return [];
    const department = departmentOf(lot);
    const reason: LotPoolLeftOut["reason"] = wasTaken
      ? { kind: belowMinimum ? "belowMinimum" : "rowTrim" }
      : shownFromDepartment(department) >= perDepartment
        ? { kind: "departmentCap", department }
        : { kind: "notReached" };
    return [{ saleId: sale.id, lotId: lot.id, featuredRank, reason }];
  };
  const leftOut = [
    ...taken
      .filter((entry) => !kept.includes(entry))
      .flatMap((entry) => leftOutOf(entry.lot, entry.queueIndex, true)),
    ...remaining.flatMap((queue, queueIndex) =>
      queue.flatMap((lot) => leftOutOf(lot, queueIndex, false)),
    ),
  ];
  return { taken: takes, leftOut };
}

/** The lots of the lots section: `pickLotPoolTraced` without the reasons. */
export function pickLotPool(input: LotPoolInput): Lot[] {
  return pickLotPoolTraced(input).lots;
}
