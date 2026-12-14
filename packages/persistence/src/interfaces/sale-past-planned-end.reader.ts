import type { Database } from "@auction/db";

/** A room sale past its planned end that still has open lots and no room running. */
export type SalePastPlannedEndCandidate = {
  saleId: string;
  saleTitle: string;
  saleEndTime: Date;
  openLots: number;
};

/**
 * What the past-planned-end sweep reads. Read-only; the rule that decides whether a candidate
 * needs an alert is `salePastPlannedEndWithOpenLots` in the domain, applied by the sweep.
 */
export interface ISalePastPlannedEndReader {
  /**
   * Onsite and hybrid sales not yet ended or cancelled, whose planned end is at or before
   * `endedBefore`, with at least one open lot (active, or scheduled and already due to start) and
   * no live or paused room session (a running room is covered by the left-open alert). Sales
   * already alerted for their current planned end are left out, so they never fill the batch.
   * Oldest end first. Bounded by `limit`.
   */
  listCandidates(input: { endedBefore: Date; limit: number }): Promise<
    SalePastPlannedEndCandidate[]
  >;
  /** Takes a lock held to the end of `tx`, so two sweeps at once take turns on one planned end. */
  lockSale(saleId: string, saleEndTime: Date, tx?: Database): Promise<void>;
  /**
   * Whether an alert was already recorded for the sale at this planned end. Moving the end time
   * makes it a new overrun, so it is alerted again.
   */
  alerted(saleId: string, saleEndTime: Date, tx?: Database): Promise<boolean>;
}
