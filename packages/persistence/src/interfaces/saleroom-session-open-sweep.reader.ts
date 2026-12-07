import type { Database } from "@auction/db";

/** A live or paused session whose sale is past its planned end: it may have been left open. */
export type SaleroomSessionOpenCandidate = {
  sessionId: string;
  saleId: string;
  saleTitle: string;
  status: "live" | "paused";
  /** Its newest event, else when the session started or was created. */
  lastActivityAt: Date;
  saleEndTime: Date;
};

/**
 * What the left-open sweep reads. Read-only; the rule that decides whether a candidate was left
 * open is `saleroomSessionLeftOpen` in the domain, applied by the sweep.
 */
export interface ISaleroomSessionOpenSweepReader {
  /**
   * Live or paused sessions whose sale's planned end is at or before `endedBefore`, whose last
   * activity is at or before `idleBefore`, longest-quiet first. Bounded by `limit`.
   */
  listCandidates(input: {
    endedBefore: Date;
    idleBefore: Date;
    limit: number;
  }): Promise<SaleroomSessionOpenCandidate[]>;
  /** Takes a lock held to the end of `tx`, so two sweeps at once take turns on one session. */
  lockSession(sessionId: string, tx?: Database): Promise<void>;
  /** Whether an alert for the session was already recorded for `alertDay` (UTC, YYYY-MM-DD). */
  alertedOn(sessionId: string, alertDay: string, tx?: Database): Promise<boolean>;
}
