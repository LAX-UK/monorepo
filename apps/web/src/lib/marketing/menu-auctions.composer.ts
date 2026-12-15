import type { ListSalesQuery } from "@/lib/data/http/sales.types";
import {
  MENU_AUCTION_FETCH,
  type MenuAuctionTile,
  type MenuAuctions,
  departmentLookup,
  selectMenuAuctions,
  selectMenuDepartments,
} from "@/lib/marketing/menu-auctions";
import type { SaleListRow } from "@/lib/sale-list-row";
import { resolveWithin } from "@auction/marketing-ui/resolve-within";
import type { Category } from "@auction/types";

/** The header never waits longer than this for the catalogue; a warm cache answers well within it. */
export const MENU_AUCTIONS_TIMEOUT_MS = 1200;

/** The slice of the public sales list the menu reads. */
export type MenuSalesReader = (query: ListSalesQuery) => Promise<SaleListRow[]>;

/**
 * The public categories: they name the departments on sale tiles and are the departments of the
 * quiet-week row. Empty when they cannot be read (tiles then omit the names and the row is not drawn).
 */
export type MenuCategoryReader = () => Promise<Category[]>;

/** Live and scheduled sales, soonest start first. */
export const OPEN_MENU_SALES_QUERY: ListSalesQuery = {
  statuses: ["active", "scheduled"],
  sort: "startAsc",
  limit: MENU_AUCTION_FETCH,
};

/**
 * The latest ended sales, read only when nothing is live or coming up: their lots give the
 * departments without a staff picture one, as Home's Departments section takes it from its lots.
 */
export const ENDED_MENU_SALES_QUERY: ListSalesQuery = {
  status: "ended",
  sort: "endDesc",
  limit: MENU_AUCTION_FETCH,
};

async function loadMenuAuctions(
  read: MenuSalesReader,
  categories: MenuCategoryReader,
  now: () => Date,
): Promise<MenuAuctions | null> {
  const [open, departments] = await Promise.all([
    read(OPEN_MENU_SALES_QUERY),
    categories().catch((): Category[] => []),
  ]);
  const current = selectMenuAuctions(open, now(), departmentLookup(departments));
  if (current) return current;
  // A quiet week: the departments, as Home shows them. A failed ended read leaves the departments
  // with a staff picture; the rest then have none.
  const ended = await read(ENDED_MENU_SALES_QUERY).catch((): SaleListRow[] => []);
  const seen = new Set(open.map((row) => row.sale.id));
  return selectMenuDepartments(departments, [
    ...open,
    ...ended.filter((row) => !seen.has(row.sale.id)),
  ]);
}

/**
 * The Auctions menu's tiles (sales, else departments): none (the plain link list) on any failure and after the timeout, so
 * a slow or broken catalogue never holds up or breaks the header.
 */
export async function composeMenuAuctions(
  read: MenuSalesReader,
  categories: MenuCategoryReader,
  options: { timeoutMs?: number; now?: () => Date } = {},
): Promise<MenuAuctions | null> {
  const { timeoutMs = MENU_AUCTIONS_TIMEOUT_MS, now = () => new Date() } = options;
  return resolveWithin<MenuAuctions | null>(
    loadMenuAuctions(read, categories, now).catch(() => null),
    timeoutMs,
    null,
  );
}

export type { MenuAuctionTile };
