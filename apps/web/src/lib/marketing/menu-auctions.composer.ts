import type { ListSalesQuery } from "@/lib/data/http/sales.types";
import {
  MENU_AUCTION_FETCH,
  type MenuAuctionTile,
  type MenuAuctions,
  type MenuDepartmentLookup,
  selectMenuAuctions,
} from "@/lib/marketing/menu-auctions";
import type { SaleListRow } from "@/lib/sale-list-row";
import { resolveWithin } from "@auction/marketing-ui/resolve-within";

/** The header never waits longer than this for the catalogue; a warm cache answers well within it. */
export const MENU_AUCTIONS_TIMEOUT_MS = 1200;

/** The slice of the public sales list the menu reads. */
export type MenuSalesReader = (query: ListSalesQuery) => Promise<SaleListRow[]>;

/** Department names by category id; empty when they cannot be read (tiles then omit them). */
export type MenuDepartmentReader = () => Promise<MenuDepartmentLookup>;

/** Live and scheduled sales, soonest start first. */
export const OPEN_MENU_SALES_QUERY: ListSalesQuery = {
  statuses: ["active", "scheduled"],
  sort: "startAsc",
  limit: MENU_AUCTION_FETCH,
};

/** The latest ended sales, read only when nothing is live or coming up (results fill from these and the open read together). */
export const ENDED_MENU_SALES_QUERY: ListSalesQuery = {
  status: "ended",
  sort: "endDesc",
  limit: MENU_AUCTION_FETCH,
};

async function loadMenuAuctions(
  read: MenuSalesReader,
  departments: MenuDepartmentReader,
  now: () => Date,
): Promise<MenuAuctions | null> {
  const [open, lookup] = await Promise.all([
    read(OPEN_MENU_SALES_QUERY),
    departments().catch((): MenuDepartmentLookup => new Map()),
  ]);
  const current = selectMenuAuctions(open, now(), lookup);
  if (current && current.kind !== "results") return current;
  // Nothing is live or coming up. The open read can still hold ATG sales whose bidding has closed
  // (results already), so results come from open and ended rows together, one row per sale id.
  const ended = await read(ENDED_MENU_SALES_QUERY);
  const seen = new Set(open.map((row) => row.sale.id));
  const merged = [...open, ...ended.filter((row) => !seen.has(row.sale.id))];
  return selectMenuAuctions(merged, now(), lookup);
}

/**
 * The Auctions menu's tiles: none (the plain link list) on any failure and after the timeout, so
 * a slow or broken catalogue never holds up or breaks the header.
 */
export async function composeMenuAuctions(
  read: MenuSalesReader,
  departments: MenuDepartmentReader,
  options: { timeoutMs?: number; now?: () => Date } = {},
): Promise<MenuAuctions | null> {
  const { timeoutMs = MENU_AUCTIONS_TIMEOUT_MS, now = () => new Date() } = options;
  return resolveWithin<MenuAuctions | null>(
    loadMenuAuctions(read, departments, now).catch(() => null),
    timeoutMs,
    null,
  );
}

export type { MenuAuctionTile };
