/**
 * A room sale (onsite or hybrid) whose planned end has passed while lots are still open. Room
 * sales never close their lots by the clock: only the room does, by hammer, no sale, End sale or
 * Close session. A room that never opened, or that nobody finished, would otherwise leave those
 * lots open without anyone being told. This is the one rule for when that has happened. Nothing
 * here closes anything: staff are alerted and a person runs the room or ends the sale.
 */

export type SalePastPlannedEndFacts = {
  /** The sale's planned end. */
  saleEndTime: Date;
  /** Lots of the sale that are still open for bids. */
  openLots: number;
  now: Date;
};

export type SalePastPlannedEnd = {
  openLots: number;
  saleEndTime: Date;
};

/** The facts the alert states, or null when the sale is not past its end with lots open. */
export function salePastPlannedEndWithOpenLots(
  facts: SalePastPlannedEndFacts,
): SalePastPlannedEnd | null {
  if (facts.openLots <= 0) return null;
  if (facts.saleEndTime.getTime() > facts.now.getTime()) return null;
  return { openLots: facts.openLots, saleEndTime: facts.saleEndTime };
}

/** The aggregate and event the alert is recorded as. It is raised once per sale. */
export const SALE_PAST_PLANNED_END_EVENT = "saleroom.sale_past_planned_end";
export const SALE_AGGREGATE = "sale";

/** What staff are told: ids, a title, a count and a time only. */
export type SalePastPlannedEndPayload = {
  saleId: string;
  saleTitle: string;
  openLots: number;
  saleEndTime: string;
};
