import type { IPublicLotResultReader } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import {
  ANONYMOUS_LOT_VIEWER,
  type LotForViewer,
  type LotViewer,
  isViewersLot,
  lotForViewer,
} from "./public-lot-parties.js";

/**
 * A lot whose result is still open as the public reads it: ended, with no buyer and no price. The
 * winner who did not pay, the offer to the next bidder and the new buyer's invoice stay out of it,
 * so the public learns only that the lot has ended.
 */
export function asResultPending<T extends Lot>(lot: T): T {
  return {
    ...lot,
    winnerId: null,
    buyerLegalEntityId: null,
    currentPrice: lot.startingPrice,
    resultPending: true,
  };
}

/**
 * The ended lots among `lots` whose result is not final, presented as ended with no result. Other
 * lots, and every lot when the reader is not wired, are returned as they are.
 */
async function withPublicLotResults<T extends Lot>(
  reader: IPublicLotResultReader | null | undefined,
  lots: readonly T[],
): Promise<T[]> {
  if (!reader) return [...lots];
  const endedIds = lots.filter((lot) => lot.status === "ended").map((lot) => lot.id);
  if (endedIds.length === 0) return [...lots];
  const pending = await reader.pendingAmong(endedIds);
  if (pending.size === 0) return [...lots];
  return lots.map((lot) => (pending.has(lot.id) ? asResultPending(lot) : lot));
}

/**
 * Lots as a non-staff reader gets them, and the one place that decides it: an open result is shown
 * as ended with no price, and no buyer or seller id leaves unless the reader is that party. Every
 * public, bidder and dashboard read of a lot goes through here; staff reads do not, since they see
 * the real buyer and price.
 */
export async function presentLotsForPublic<T extends Lot>(
  reader: IPublicLotResultReader | null | undefined,
  lots: readonly T[],
  viewer: LotViewer = ANONYMOUS_LOT_VIEWER,
): Promise<LotForViewer<T>[]> {
  const open = await withPublicLotResults(reader, lots);
  return open.map((lot) => lotForViewer(lot, viewer));
}

/**
 * Lots as a signed-in reader sees them on their dashboard: their own lots with their buyer and
 * price, so a buyer sees what they paid; every other lot with an open result shown as ended. No
 * lot carries a party id that is not the reader's.
 */
export async function presentLotsForViewer<T extends Lot>(
  reader: IPublicLotResultReader | null | undefined,
  lots: readonly T[],
  viewer: LotViewer,
): Promise<LotForViewer<T>[]> {
  const others = lots.filter((lot) => !isViewersLot(lot, viewer));
  const presented = new Map(
    (await presentLotsForPublic(reader, others, viewer)).map((lot) => [lot.id, lot]),
  );
  return lots.map((lot) => presented.get(lot.id) ?? lotForViewer(lot, viewer));
}
