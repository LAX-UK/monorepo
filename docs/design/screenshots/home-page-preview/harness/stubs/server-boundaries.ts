import type { SaleListRow } from "@/lib/sale-list-row";
import type { Lot } from "@auction/types";
import { currentScenario } from "../scenarios";

/** The network boundary of the home page, answered from the scenario's fixtures. */
type LotQuery = { saleId?: string; status?: string; sort?: string; limit?: number };

export async function fetchHomeLots(q: LotQuery): Promise<Lot[]> {
  const lots = (currentScenario().lotsBySale[q.saleId ?? ""] ?? []).filter(
    (lot) => !q.status || lot.status === q.status,
  );
  const ordered =
    q.sort === "hammerDesc"
      ? [...lots].sort((a, b) => Number(b.currentPrice) - Number(a.currentPrice))
      : [...lots].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return ordered.slice(0, q.limit ?? 24);
}

export async function fetchHomeSales(q: { status?: string; statuses?: string[] }): Promise<
  SaleListRow[]
> {
  if (currentScenario().salesFail) throw new Error("sales read failed");
  const wanted = q.statuses ?? (q.status ? [q.status] : []);
  return currentScenario().rows.filter((row) => wanted.includes(row.sale.status));
}

export const fetchHomeSellingStaffImage = async () => null;

export async function getHomeExtras() {
  const s = currentScenario();
  return { categories: s.categories, artists: [], press: [], treatments: {} };
}

export const cachedResolveArtistNames = async () => ({});
export const getServerSessionUser = async () => null;
export const getServerWatchedLotIdSet = async () => new Set<string>();
