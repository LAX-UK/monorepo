import type { LotLifecycleKind } from "@auction/domain";
import { isLotRunCompleted, isLotRunSkipped } from "@auction/domain";
import type { LotStatus } from "@auction/types";

/** The id of the page's stream panel, so "Watch" can take the viewer to it. */
export const SALE_STREAM_ANCHOR = "sale-stream";

/** Where "Watch" goes: the stream panel on this page, or nowhere when the page has no stream. */
export function saleStreamHref(hasStream: boolean): string | null {
  return hasStream ? `#${SALE_STREAM_ANCHOR}` : null;
}

/** One lot of the sale as the room strip knows it: its place in the order of sale and its face. */
export type RoomLot = {
  id: string;
  lotNumber: number | null;
  title: string;
  /** The lot's status as last read; a withdrawn lot is not counted in the lots away. */
  status?: string | undefined;
  imageUrl?: string | null | undefined;
};

/** What the page knows of the sale's room: the order of sale and where to watch it. */
export type RoomContext = {
  /** The sale's lots in order of sale. */
  lots: readonly RoomLot[];
  /** The sale's stream, when it has one the viewer may watch. */
  watchHref: string | null;
  /** The sale page, which lists the order of sale. */
  orderOfSaleHref: string | null;
};

/** The lifecycles in which the room is bidding on this sale now. */
const ROOM_LIVE: ReadonlySet<LotLifecycleKind> = new Set([
  "liveSaleroom",
  "inRoomLive",
  "inRoomOnBlock",
]);

/** Whether the room is bidding on this sale now, so the lot is either on the block or waiting. */
export function isRoomLive(lifecycle: LotLifecycleKind): boolean {
  return ROOM_LIVE.has(lifecycle);
}

/** Withdrawn, voided or already ended: the room will not bring this lot to the block again. */
function isOutOfRun(lot: RoomLot): boolean {
  if (lot.status === undefined) return false;
  const status = lot.status as LotStatus;
  return isLotRunSkipped(status) || isLotRunCompleted(status);
}

/**
 * How many lots stand between the block and this lot, counting this one: 1 when it is next. Lots
 * withdrawn from the sale, or already ended out of order, are not in the room's run ahead, so they
 * are skipped. Statuses are as of render; they refresh with the live feed when it is available.
 * `null` when the lot is on the block, behind it, or the order does not hold both.
 */
export function lotsAwayOf(
  lots: readonly RoomLot[],
  currentLotId: string | null,
  lotId: string,
): number | null {
  if (currentLotId === null || currentLotId === lotId) return null;
  const current = lots.findIndex((lot) => lot.id === currentLotId);
  const mine = lots.findIndex((lot) => lot.id === lotId);
  if (current < 0 || mine <= current) return null;
  let away = 0;
  for (const lot of lots.slice(current + 1, mine)) {
    if (!isOutOfRun(lot)) away += 1;
  }
  // This lot itself always counts: the viewer is asking how far away it is.
  away += 1;
  return away > 0 ? away : null;
}

/** The lot as the room calls it: "Lot 9", or its title when it has no number. */
function lotLabel(lot: Pick<RoomLot, "lotNumber" | "title">): string {
  return lot.lotNumber !== null ? `Lot ${lot.lotNumber}` : lot.title;
}

function lotsAwayText(away: number): string {
  return `This lot is ${away} ${away === 1 ? "lot" : "lots"} away`;
}

/** What the strip draws; every word is decided here so the component only prints it. */
export type RoomStripView = {
  onBlock: boolean;
  lotsAway: number | null;
  headline: string;
  /** The line under the headline, before the order-of-sale link. */
  detail: string | null;
  orderOfSaleHref: string | null;
  watchHref: string | null;
  /** The lot to picture: this one when it is on the block, otherwise the one that is. */
  thumbnail: { src: string } | null;
};

export type RoomStripInput = {
  lifecycle: LotLifecycleKind;
  lotId: string;
  currentLotId: string | null;
  room: RoomContext;
};

/**
 * The strip in the price box while the sale is live: whether this lot is on the block, which is
 * and how far away this one is. `null` before the sale starts and once it is over.
 */
export function buildRoomStrip(input: RoomStripInput): RoomStripView | null {
  if (!isRoomLive(input.lifecycle)) return null;
  const { room } = input;
  const base = { orderOfSaleHref: room.orderOfSaleHref, watchHref: room.watchHref };

  if (input.currentLotId === input.lotId) {
    const mine = room.lots.find((lot) => lot.id === input.lotId);
    return {
      ...base,
      onBlock: true,
      lotsAway: null,
      headline: "On the block now",
      detail: "The auctioneer is taking bids for this lot",
      thumbnail: mine?.imageUrl ? { src: mine.imageUrl } : null,
    };
  }

  const current =
    input.currentLotId !== null ? room.lots.find((lot) => lot.id === input.currentLotId) : null;
  if (!current) {
    return {
      ...base,
      onBlock: false,
      lotsAway: null,
      headline: "The sale is live",
      detail: "The auctioneer is between lots",
      thumbnail: null,
    };
  }

  const away = lotsAwayOf(room.lots, input.currentLotId, input.lotId);
  return {
    ...base,
    onBlock: false,
    lotsAway: away,
    headline: `${lotLabel(current)} is on the block now`,
    detail: away !== null ? lotsAwayText(away) : null,
    thumbnail: current.imageUrl ? { src: current.imageUrl } : null,
  };
}
