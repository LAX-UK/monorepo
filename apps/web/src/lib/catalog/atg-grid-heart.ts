import type { LotStatus } from "@auction/types";

/**
 * Whether a lot grid or its quick look leaves out Watch for a lot run on ATG: bidding on it has
 * closed (its display status reads "ended"), or the viewer may not take part (staff). A lot LAX
 * runs follows each surface's own rule. Lists read this from the lot's own tags (its display status);
 * the lot page also needs the sale's phase (`atgLotPageWatchable`).
 */
export function atgHeartWithheld(
  external: boolean | undefined,
  status: LotStatus,
  mayTakePart: boolean | null | undefined,
): boolean | undefined {
  return external && (status === "ended" || mayTakePart === false);
}
