import type { LotStatus } from "@auction/types";
import type { SaleroomRealtimePayload } from "@auction/types";

export type SaleroomEndedLotPatch = {
  status: Extract<LotStatus, "ended" | "voided">;
  hasWinner: boolean;
};

/** Derive a catalog lot patch from hammer/no_sale saleroom events. */
export function extractSaleroomEndedLotPatch(
  event: SaleroomRealtimePayload,
): SaleroomEndedLotPatch | null {
  if (event.kind !== "hammer" && event.kind !== "no_sale") return null;
  if (!event.lotId) return null;

  const status: SaleroomEndedLotPatch["status"] = event.lotStatus === "voided" ? "voided" : "ended";
  return { status, hasWinner: event.lotOutcome === "sold" };
}
