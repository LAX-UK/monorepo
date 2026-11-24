import type { SaleListRow } from "@/lib/sale-list-row";
import type { Lot } from "@auction/types";
import { currentScenario } from "../scenarios";

/** The network boundary of the home page, answered from the scenario's fixtures. */
type LotQuery = { saleId?: string; status?: string; sort?: string; limit?: number };

export async function fetchHomeLots(q: LotQuery): Promise<Lot[]> {
  const lots = (currentScenario().lotsBySale[q.saleId ?? ""] ?? []).filter(
    (lot) => !q.status || lot.status === q.status,
  );
  // The API's two orders: newest catalogued first by default, dearest first for `hammerDesc`.
  const ordered =
    q.sort === "hammerDesc"
      ? [...lots].sort((a, b) => Number(b.currentPrice) - Number(a.currentPrice))
      : [...lots].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return ordered.slice(0, q.limit ?? 24);
}

export async function fetchHomeSales(q: { status?: string; statuses?: string[] }): Promise<
  SaleListRow[]
> {
  const wanted = q.statuses ?? (q.status ? [q.status] : []);
  return currentScenario().rows.filter((row) => wanted.includes(row.sale.status));
}

export const fetchHomeSellingStaffImage = async () => null;

export async function getHomeExtras() {
  const s = currentScenario();
  return { categories: s.categories, artists: s.artists, press: s.press, treatments: {} };
}

export const cachedResolveArtistNames = async () => currentScenario().artistNames;
export const getServerSessionUser = async () => null;
export const getServerWatchedLotIdSet = async () => new Set<string>();
