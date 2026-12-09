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
   * `endedBefore`, with at least one open lot and no live or paused room session (a running room
   * is covered by the left-open alert). Oldest end first. Bounded by `limit`.
   */
  listCandidates(input: { endedBefore: Date; limit: number }): Promise<
    SalePastPlannedEndCandidate[]
  >;
  /** Takes a lock held to the end of `tx`, so two sweeps at once take turns on one sale. */
  lockSale(saleId: string, tx?: Database): Promise<void>;
  /** Whether the alert was already recorded for the sale: it is raised once per sale. */
  alerted(saleId: string, tx?: Database): Promise<boolean>;
}
