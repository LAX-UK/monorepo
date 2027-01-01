import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import type { AtgSaleOwnershipSnapshot, Lot, Sale, WatchedLotAtgSale } from "@auction/types";
import { isAtgOwnedCatalogSale } from "@auction/validators";
import {
  applySellingPlatforms,
  loadDraftOwnerships,
  withAtgLotsOfSales,
} from "./sale-selling-platform.js";

export type WatchedAtgLots<T> = {
  /** The lots, those of listed ATG sales carrying the tags the public lot lists give them. */
  lots: T[];
  /** By sale id; sales that are not on ATG are absent. */
  sales: Map<string, WatchedLotAtgSale>;
};

/** The auction closed with nothing sold: a public marketplace sale the catalogue stops showing. */
function isNoLongerShown(sale: Sale, owned: AtgSaleOwnershipSnapshot): boolean {
  return (
    !sale.isTest &&
    owned.atgLinked &&
    owned.atgRemoteStatus === "closed" &&
    owned.atgSoldLotCount === 0 &&
    owned.atgDistribution === "public_marketplace"
  );
}

function listedSale(sale: Sale): WatchedLotAtgSale {
  return {
    listing: "listed",
    status: sale.status,
    ...(sale.sellingPlatform ? { sellingPlatform: sale.sellingPlatform } : {}),
    ...(sale.atgAuctionState ? { atgAuctionState: sale.atgAuctionState } : {}),
    ...(sale.atgDistribution ? { atgDistribution: sale.atgDistribution } : {}),
    ...(sale.atgBiddingClosed !== undefined ? { atgBiddingClosed: sale.atgBiddingClosed } : {}),
    ...(sale.atgWhiteLabelUrl ? { atgWhiteLabelUrl: sale.atgWhiteLabelUrl } : {}),
    startTime: sale.startTime,
    endTime: sale.endTime,
  };
}

/**
 * What a person's watched lots say about ATG. The tagging and the public gate are the ones the
 * public catalogue uses, so a private or test auction is never described here either.
 */
export async function readWatchedAtgLots<T extends Pick<Lot, "id" | "saleId" | "status">>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships" | "getLotResults">,
  sales: Sale[],
  lots: T[],
): Promise<WatchedAtgLots<T>> {
  const ownership = await loadDraftOwnerships(reader, sales);
  const listed = applySellingPlatforms(ownership, sales).filter(isAtgOwnedCatalogSale);
  const out = new Map(listed.map((sale) => [sale.id, listedSale(sale)]));
  for (const sale of sales) {
    const owned = ownership.get(sale.id);
    if (owned && isNoLongerShown(sale, owned)) out.set(sale.id, { listing: "no_longer_shown" });
  }
  return { lots: await withAtgLotsOfSales(reader, listed, lots), sales: out };
}
