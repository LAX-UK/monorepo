import { type AtgSaleSyncView, isAtgLotEnded } from "@auction/types";

/** The close confirm names how many lots are still open, so nobody closes by surprise. */
export function closeConfirmBody(body: string, view: Pick<AtgSaleSyncView, "lots">): string {
  const open = view.lots.filter((lot) => lot.atgLotId && !isAtgLotEnded(lot)).length;
  if (open === 0) return body;
  return `${open === 1 ? "1 lot is" : `${open} lots are`} still open on ATG. ${body}`;
}
