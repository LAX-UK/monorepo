import type { AtgLotPublicResult, Lot, Sale } from "@auction/types";
import type { ISaleChannelReader } from "../repositories/interfaces/sale-channel.reader.js";

/**
 * Sets `sellingPlatform` (and `atgAuctionState` for ATG-owned sales) on draft sales, the only
 * status ATG can own. Other statuses skip the lookup, so public reads pay nothing unless a
 * draft is in the result.
 */
export async function withSellingPlatforms<T extends Sale>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships"> | null,
  sales: T[],
): Promise<T[]> {
  const draftIds = sales.filter((s) => s.status === "draft").map((s) => s.id);
  if (!reader || draftIds.length === 0) return sales;
  const ownership = await reader.getSaleOwnerships(draftIds);
  return sales.map((s) => {
    const owned = ownership.get(s.id);
    if (!owned) return s;
    if (owned.sellingPlatform !== "atg") return { ...s, sellingPlatform: owned.sellingPlatform };
    const state = atgSaleState(owned.atgRemoteStatus);
    return {
      ...s,
      sellingPlatform: "atg",
      atgAuctionState: state,
      atgDistribution: owned.atgDistribution,
      ...(owned.atgWhiteLabelUrl ? { atgWhiteLabelUrl: owned.atgWhiteLabelUrl } : {}),
      atgBiddingClosed: owned.atgLotCount > 0 && owned.atgEndedLotCount >= owned.atgLotCount,
      atgLotCount: owned.atgLotCount,
      // Results are public only once staff have closed the auction.
      ...(state === "ended" ? { atgSoldLotCount: owned.atgSoldLotCount } : {}),
    };
  });
}

type AtgSaleState = "live" | "ended";

function atgSaleState(remoteStatus: string | null): AtgSaleState {
  return remoteStatus === "published" ? "live" : "ended";
}

/**
 * What a public read says about one lot of an ATG-run sale. Whether it has ended comes from
 * ATG's polled status. Its result (sold, hammer) is only given once the auction is closed:
 * until then ATG's figures are not final, so the page says "Closed" and nothing more.
 */
function atgLotFields(
  state: AtgSaleState,
  result: AtgLotPublicResult | undefined,
): Pick<Lot, "atgSaleState" | "atgClosed" | "atgSold" | "atgHammerPrice"> {
  if (state === "live") {
    return { atgSaleState: state, atgClosed: result != null && result.outcome !== "open" };
  }
  // No ATG record, or a lot ATG still reports as open (waiting, offered, unknown status or never
  // polled): the auction is closed but nothing says how this lot ended, so give no result.
  if (!result || result.outcome === "open") return { atgSaleState: state, atgClosed: true };
  const sold = result.outcome === "sold";
  return {
    atgSaleState: state,
    atgClosed: true,
    atgSold: sold,
    ...(sold && result.hammerPrice ? { atgHammerPrice: result.hammerPrice } : {}),
  };
}

/**
 * Public lot lists: tags draft lots whose sale is ATG-owned with `atgSaleState`, whether ATG has
 * ended each lot (`atgClosed`) and, once the auction is closed, its result (`atgSold`,
 * `atgHammerPrice`), so cards can show the ATG state instead of the LAX draft status and price.
 */
export async function withAtgLotStates<T extends Lot>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships" | "getLotResults"> | null,
  lots: T[],
): Promise<T[]> {
  const saleIds = [
    ...new Set(lots.flatMap((l) => (l.status === "draft" && l.saleId ? [l.saleId] : []))),
  ];
  if (!reader || saleIds.length === 0) return lots;
  const ownership = await reader.getSaleOwnerships(saleIds);
  const states = new Map<string, AtgSaleState>();
  for (const [saleId, owned] of ownership) {
    if (owned.sellingPlatform !== "atg") continue;
    states.set(saleId, atgSaleState(owned.atgRemoteStatus));
  }
  if (states.size === 0) return lots;
  const results = await reader.getLotResults([...states.keys()]);
  return lots.map((lot) => {
    const state = lot.status === "draft" && lot.saleId ? states.get(lot.saleId) : undefined;
    return state ? { ...lot, ...atgLotFields(state, results.get(lot.id)) } : lot;
  });
}

/**
 * Tags the lots of ATG-run sales like {@link withAtgLotStates}, for callers that already hold the
 * sales (so no second ownership lookup is needed); only draft lots of ATG-run sales are tagged.
 */
export async function withAtgLotsOfSales<T extends Lot>(
  reader: Pick<ISaleChannelReader, "getLotResults"> | null,
  sales: ReadonlyArray<Pick<Sale, "id" | "atgAuctionState">>,
  lots: T[],
): Promise<T[]> {
  const states = new Map(
    sales.flatMap((s) => (s.atgAuctionState ? [[s.id, s.atgAuctionState] as const] : [])),
  );
  if (!reader || states.size === 0 || lots.length === 0) return lots;
  const results = await reader.getLotResults([...states.keys()]);
  return lots.map((lot) => {
    const state = lot.status === "draft" && lot.saleId ? states.get(lot.saleId) : undefined;
    return state ? { ...lot, ...atgLotFields(state, results.get(lot.id)) } : lot;
  });
}

/** Tags the lots of one ATG-run sale; other sales pass through. */
export function withAtgLotResults<T extends Lot>(
  reader: Pick<ISaleChannelReader, "getLotResults"> | null,
  sale: Pick<Sale, "id" | "atgAuctionState">,
  lots: T[],
): Promise<T[]> {
  return withAtgLotsOfSales(reader, [sale], lots);
}
