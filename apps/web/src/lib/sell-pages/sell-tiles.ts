import { type SellDepartmentCard, sellDepartmentCards } from "@/lib/marketing/sell-landing";
import { SELL_COLLECTION_PAGES } from "@/lib/sell-pages/sell-collection-pages";

/** One picture tile on /sell: a department, its staff picture, and where the tile leads. */
export type SellDepartmentTile = SellDepartmentCard & {
  /** The department's own picture; null shows the quiet placeholder on the mat. */
  imageKey: string | null;
};

const COLLECTION_IDS: ReadonlySet<string> = new Set(SELL_COLLECTION_PAGES.map((page) => page.id));

/**
 * The tiles of What we sell: every visible department except estates and corporate disposals,
 * which are a way of selling rather than a kind of work and sit in a line under the tiles.
 * `pictures` maps a department's slug to the key of its picture.
 */
export function sellDepartmentTiles(
  pictures: Readonly<Record<string, string | null>>,
): SellDepartmentTile[] {
  return sellDepartmentCards()
    .filter((card) => !COLLECTION_IDS.has(card.id))
    .map((card) => ({ ...card, imageKey: pictures[card.id] ?? null }));
}
