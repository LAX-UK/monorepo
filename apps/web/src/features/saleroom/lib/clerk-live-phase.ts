import type { LotRunProgress } from "@/lib/saleroom/lot-run-progress";
import type { PublicSaleroomSessionStatus } from "@/lib/saleroom/public-session-status";

export type ClerkLivePhase = "setup" | "betweenLots" | "selling" | "paused" | "concluded" | "ended";

export function deriveClerkLivePhase(
  sessionStatus: PublicSaleroomSessionStatus["status"],
  progress: Pick<LotRunProgress, "betweenLots">,
  currentLotId: string | null,
  allLotsDone = false,
  saleEnded = false,
): ClerkLivePhase {
  const sessionOpen = sessionStatus === "live" || sessionStatus === "paused";
  // A sale that has ended has no room to set up: what is left is a record of it. A room still
  // open on an ended sale (it could not be closed) is concluded, so it can be closed by hand.
  if (!sessionOpen) return saleEnded ? "ended" : "setup";
  if (allLotsDone || saleEnded) return "concluded";
  if (sessionStatus === "paused") return "paused";
  if (progress.betweenLots || currentLotId == null) return "betweenLots";
  return "selling";
}

/**
 * Whether the room still has lots to offer, so the clerk cannot close it: Pause is the tool for a
 * break, and ending the sale from its admin page finishes it early.
 */
export function clerkPhaseHasLotsToOffer(phase: ClerkLivePhase): boolean {
  return phase === "betweenLots" || phase === "selling" || phase === "paused";
}
