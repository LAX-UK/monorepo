export type PublicSaleroomSessionStatus = {
  status: "none" | "pending" | "live" | "paused" | "ended";
  currentLotId: string | null;
  /** Next advanceable lot in run order; present when session is live/paused. */
  nextLotId?: string | null;
  /** The lot on the block by name, from the room's own read; live socket events carry ids only. */
  currentLot?: { id: string; lotNumber: number | null; title: string } | null;
};

export function isSaleroomSessionActive(status: PublicSaleroomSessionStatus["status"]): boolean {
  return status === "live" || status === "paused";
}

/** Live floor only — paused sessions block bidding. */
export function isSaleroomSessionLive(status: PublicSaleroomSessionStatus["status"]): boolean {
  return status === "live";
}
