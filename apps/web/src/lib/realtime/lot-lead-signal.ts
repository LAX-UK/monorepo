/**
 * A browser event the lot page sends when the signed-in bidder's place on a live lot changes:
 * `leading` is true when they hold the lead and false once someone takes it. The header's outbid
 * prompt listens for it (see `lib/navigation/ended-lots.ts`) so it clears the moment the bidder
 * retakes the lead, instead of waiting for the next re-read of the account facts.
 */
export const LOT_LEAD_SIGNAL = "lax:lotLead";

export type LotLeadSignalDetail = { lotId: string; leading: boolean };

export function announceLotLead(detail: LotLeadSignalDetail): void {
  window.dispatchEvent(new CustomEvent<LotLeadSignalDetail>(LOT_LEAD_SIGNAL, { detail }));
}
