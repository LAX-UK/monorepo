import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import type { AtgLotPublicResult, AtgSaleOwnershipSnapshot, Lot, Sale } from "@auction/types";
import type { ReadableLot } from "../lib/public-lot-parties.js";

/**
 * The flat buyer's premium a public page may print as ATG's charge, or undefined. ATG takes one
 * flat rate, so a sale with bands (or bands that cannot be read) has none to show. While the last
 * sync or fee check left an error, ATG may not hold LAX's current rate, so none is shown either.
 */
function publicPremiumRate(
  sale: Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers">,
  owned: Pick<AtgSaleOwnershipSnapshot, "atgHasSyncError">,
): string | undefined {
  if (owned.atgHasSyncError) return undefined;
  if (sale.buyerPremiumTiers != null && !isEmptyList(sale.buyerPremiumTiers)) return undefined;
  const rate = sale.buyerPremiumRate;
  return typeof rate === "string" && rate !== "" ? rate : undefined;
}

function isEmptyList(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}

/**
 * Sets `sellingPlatform` (and `atgAuctionState` for ATG-owned sales) on draft sales, the only
 * status ATG can own. Other statuses skip the lookup, so public reads pay nothing unless a
 * draft is in the result.
 */
export async function withSellingPlatforms<T extends Sale>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships"> | null | undefined,
  sales: T[],
): Promise<T[]> {
  return applySellingPlatforms(await loadDraftOwnerships(reader, sales), sales);
}

/** One batched read of where each draft sale sells; other statuses are never looked up. */
export async function loadDraftOwnerships(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships"> | null | undefined,
  sales: ReadonlyArray<Pick<Sale, "id" | "status">>,
): Promise<Map<string, AtgSaleOwnershipSnapshot>> {
  const draftIds = sales.filter((s) => s.status === "draft").map((s) => s.id);
  if (!reader || draftIds.length === 0) return new Map();
  return reader.getSaleOwnerships(draftIds);
}

/** ATG has reported every lot it was sent as ended (false when no lot was sent). */
export function isAtgBiddingClosed(
  owned: Pick<AtgSaleOwnershipSnapshot, "atgLotCount" | "atgEndedLotCount">,
): boolean {
  return owned.atgLotCount > 0 && owned.atgEndedLotCount >= owned.atgLotCount;
}

/** The pure half of {@link withSellingPlatforms}: tags sales from ownership already read. */
export function applySellingPlatforms<T extends Sale>(
  ownership: ReadonlyMap<string, AtgSaleOwnershipSnapshot>,
  sales: T[],
): T[] {
  if (ownership.size === 0) return sales;
  return sales.map((s) => {
    const owned = ownership.get(s.id);
    if (!owned) return s;
    if (owned.sellingPlatform !== "atg") return { ...s, sellingPlatform: owned.sellingPlatform };
    const ended = owned.atgRemoteStatus !== "published";
    const premiumRate = publicPremiumRate(s, owned);
    return {
      ...s,
      sellingPlatform: "atg",
      atgAuctionState: ended ? "ended" : "live",
      atgDistribution: owned.atgDistribution,
      atgBiddingClosed: isAtgBiddingClosed(owned),
      atgLotCount: owned.atgLotCount,
      ...(owned.atgWhiteLabelUrl ? { atgWhiteLabelUrl: owned.atgWhiteLabelUrl } : {}),
      ...(owned.atgSaleroomUrl ? { atgSaleroomUrl: owned.atgSaleroomUrl } : {}),
      ...(premiumRate ? { atgBuyerPremiumRate: premiumRate } : {}),
      // Results are public only once the auction is closed.
      ...(ended ? { atgSoldLotCount: owned.atgSoldLotCount } : {}),
    };
  });
}

/** Single-sale form of {@link withSellingPlatforms}. */
export async function withSellingPlatform<T extends Sale>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships"> | null | undefined,
  sale: T,
): Promise<T> {
  const [withPlatform] = await withSellingPlatforms(reader, [sale]);
  return withPlatform ?? sale;
}

type AtgSaleState = "live" | "ended";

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
  // A lot still open when the auction was closed (waiting, offered, an unknown status, or never
  // polled) has no result: it reads Closed, and is neither sold nor "not sold".
  if (result?.outcome !== "sold" && result?.outcome !== "not_sold") {
    return { atgSaleState: state, atgClosed: true };
  }
  const sold = result.outcome === "sold";
  return {
    atgSaleState: state,
    atgClosed: true,
    atgSold: sold,
    ...(sold && result.hammerPrice ? { atgHammerPrice: result.hammerPrice } : {}),
  };
}

/**
 * The one tagging rule. Draft lots of ATG-run sales get `atgSaleState`, whether ATG has ended the
 * lot (`atgClosed`) and, once the auction is closed, its result (`atgSold`, `atgHammerPrice`), so
 * cards can show the ATG state instead of the LAX draft status and price. Other lots, and lots of
 * other sales, pass through. Callers that hold the sales use this directly.
 */
export async function withAtgLotsOfSales<T extends ReadableLot>(
  reader: Pick<ISaleChannelReader, "getLotResults"> | null | undefined,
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

/** Public lot lists: finds which sales of the draft lots are ATG-run, then tags them. */
export async function withAtgLotStates<T extends ReadableLot>(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships" | "getLotResults"> | null | undefined,
  lots: T[],
): Promise<T[]> {
  const saleIds = [
    ...new Set(lots.flatMap((l) => (l.status === "draft" && l.saleId ? [l.saleId] : []))),
  ];
  if (!reader || saleIds.length === 0) return lots;
  const ownership = await reader.getSaleOwnerships(saleIds);
  const sales = [...ownership]
    .filter(([, owned]) => owned.sellingPlatform === "atg")
    .map(([id, owned]) => ({
      id,
      atgAuctionState:
        owned.atgRemoteStatus === "published" ? ("live" as const) : ("ended" as const),
    }));
  return withAtgLotsOfSales(reader, sales, lots);
}

/** Tags the lots of one ATG-run sale; other sales pass through. */
export function withAtgLotResults<T extends ReadableLot>(
  reader: Pick<ISaleChannelReader, "getLotResults"> | null | undefined,
  sale: Pick<Sale, "id" | "atgAuctionState">,
  lots: T[],
): Promise<T[]> {
  return withAtgLotsOfSales(reader, [sale], lots);
}
