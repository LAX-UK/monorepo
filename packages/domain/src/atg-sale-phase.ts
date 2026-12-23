/**
 * Where a sale run on ATG stands, before staff or visitors see it. The single place that decides
 * the phase: the public catalogue and the staff rule both read it.
 *
 * - `before`: the start is in the future.
 * - `live`: open, with the end time not yet reached.
 * - `closing`: the end time has passed while ATG still has lots open.
 * - `finished`: ATG reports every lot ended, but staff have not closed the auction.
 * - `ended`: staff closed the auction.
 */
export type AtgSalePhase = "before" | "live" | "closing" | "finished" | "ended";

export type AtgSalePhaseFacts = {
  startTime: Date | string;
  endTime: Date | string;
  /** Staff closed the auction: ATG's results are final. */
  ended: boolean;
  /** ATG has reported every sent lot ended. */
  biddingClosed?: boolean | undefined;
};

/**
 * Once staff close the auction it is `ended`. Before that, ATG's own report decides: every lot
 * ended is `finished` (results to follow); past the sale's end time with lots still open is
 * `closing`; before the start is `before`; otherwise `live`.
 */
export function atgSalePhaseOf(facts: AtgSalePhaseFacts, now: Date): AtgSalePhase {
  if (facts.ended) return "ended";
  if (new Date(facts.startTime).getTime() > now.getTime()) return "before";
  if (facts.biddingClosed === true) return "finished";
  return new Date(facts.endTime).getTime() <= now.getTime() ? "closing" : "live";
}
