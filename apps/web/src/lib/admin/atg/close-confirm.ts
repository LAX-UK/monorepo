import { type AtgSaleSyncView, isAtgLotEnded } from "@auction/types";

/** What closing an ATG auction does, as the confirm says it wherever it is asked. */
export const ATG_CLOSE_CONFIRM_BODY =
  "Closes the auction on ATG. This cannot be undone from LAX. Results keep updating for 7 days afterwards. If no lots sold, this sale becomes free to publish on lax.bid.";

/** The close confirm names how many lots are still open, so nobody closes by surprise. */
export function closeConfirmBody(body: string, view: Pick<AtgSaleSyncView, "lots">): string {
  const open = view.lots.filter((lot) => lot.atgLotId && !isAtgLotEnded(lot)).length;
  return withOpenLots(body, open);
}

/** The same warning from a count, for a menu that has no per-lot view. */
export function withOpenLots(body: string, open: number): string {
  if (open <= 0) return body;
  return `${open === 1 ? "1 lot is" : `${open} lots are`} still open on ATG. ${body}`;
}
