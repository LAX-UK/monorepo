import type { ListSalesQuery } from "@/lib/data/http/sales.types";
import type { MenuDepartmentLookup } from "@/lib/marketing/menu-balance";
import {
  MENU_RESULTS_FETCH,
  type MenuResults,
  selectMenuResults,
} from "@/lib/marketing/menu-results";
import type { SaleListRow } from "@/lib/sale-list-row";
import { resolveWithin } from "@auction/marketing-ui/resolve-within";

/** The header never waits longer than this for the catalogue; a warm cache answers well within it. */
export const MENU_RESULTS_TIMEOUT_MS = 1200;

/** The slice of the public sales list the menu reads. */
export type MenuResultsSalesReader = (query: ListSalesQuery) => Promise<SaleListRow[]>;

/** Department names by category id; empty when they cannot be read (the balance then has no departments). */
export type MenuResultsDepartmentReader = () => Promise<MenuDepartmentLookup>;

/** The latest ended sales, newest close first. */
export const RESULTS_MENU_SALES_QUERY: ListSalesQuery = {
  status: "ended",
  sort: "endDesc",
  limit: MENU_RESULTS_FETCH,
};

/**
 * The Results menu's tiles: none (Results stays a plain link) on any failure and after the
 * timeout, so a slow or broken catalogue never holds up or breaks the header.
 */
export async function composeMenuResults(
  read: MenuResultsSalesReader,
  departments: MenuResultsDepartmentReader,
  options: { timeoutMs?: number; now?: () => Date } = {},
): Promise<MenuResults | null> {
  const { timeoutMs = MENU_RESULTS_TIMEOUT_MS, now = () => new Date() } = options;
  const load = async (): Promise<MenuResults | null> => {
    const [rows, lookup] = await Promise.all([
      read(RESULTS_MENU_SALES_QUERY),
      departments().catch((): MenuDepartmentLookup => new Map()),
    ]);
    return selectMenuResults(rows, now(), lookup);
  };
  return resolveWithin<MenuResults | null>(
    load().catch(() => null),
    timeoutMs,
    null,
  );
}
