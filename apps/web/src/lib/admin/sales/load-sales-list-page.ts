import "server-only";

import { salesListController } from "@/lib/admin/admin-list-controllers";
import { applySalesLensBadges } from "@/lib/admin/apply-sales-lens-badges";
import {
  type SalesListSearchParams,
  buildSalesListPageModel,
} from "@/lib/admin/build-sales-list-page-model";
import { buildSalesActiveFilterChips } from "@/lib/admin/catalog-active-filter-chips";
import { resolveSalesListPaginationTotal } from "@/lib/admin/resolve-catalog-list-pagination-total";
import { departmentNamesById, departmentOptions } from "@/lib/admin/sales/department-names";
import { getAdminSalesListSummary } from "@/lib/data/http/admin-sales-summary.server";
import { getAtgAttention } from "@/lib/data/http/atg.server";
import { getServerCategoryReader } from "@/lib/data/http/categories.server";
import { toAdminSaleBoardRow } from "@/lib/data/view-models/admin-sales.vm";

type SaleListRow = Awaited<ReturnType<typeof salesListController.fetch>>["rows"][number];

/** Testable data/composition boundary for the sales list route. */
export async function loadAdminSalesListPage(
  sp: SalesListSearchParams,
  /** The viewer may act on ATG sales; others never ask for, nor see, its attention items. */
  options: { canManageAtg?: boolean } = {},
) {
  const model = buildSalesListPageModel(sp);
  const { query, deliveryFilter, activeLensId, lenses, activeFilterCount } = model;

  const [salesSummary, salesResult, departmentTree, atgAttention] = await Promise.all([
    // Without the summary the cards, tab counts and attention say so; they never show zeros.
    getAdminSalesListSummary().catch((error: unknown) => {
      console.error("[loadAdminSalesListPage] Failed to load the sales summary:", error);
      return null;
    }),
    salesListController.fetch(query).then(
      (result) => ({ failed: false, ...result }),
      (error: unknown) => {
        // The detail stays in the log; the list shows one sentence.
        console.error("[loadAdminSalesListPage] Failed to load the sales:", error);
        return { failed: true, rows: [] as SaleListRow[], hasNextPage: false };
      },
    ),
    // A department name is a nicety: without the tree the line simply leaves it out.
    getServerCategoryReader().then(
      (reader) => reader.tree(),
      () => [],
    ),
    options.canManageAtg ? getAtgAttention() : Promise.resolve(null),
  ]);

  const departments = departmentNamesById(departmentTree);
  const departmentChoices = departmentOptions(departmentTree);
  const boardRows = salesResult.rows.map(toAdminSaleBoardRow);
  const hasFiltersBeyondLens =
    Boolean(query.q?.trim()) ||
    Boolean(deliveryFilter) ||
    model.departmentFilter.length > 0 ||
    Boolean(model.settlementFilter) ||
    Boolean(model.setupFilter) ||
    Boolean(query.atgAttention);
  const listPaginationTotal = salesSummary
    ? resolveSalesListPaginationTotal({
        activeLensId,
        lensCounts: salesSummary.lensCounts,
        hasFiltersBeyondLens,
      })
    : undefined;
  const boardPagination =
    !salesResult.failed && (query.offset > 0 || salesResult.hasNextPage)
      ? {
          offset: query.offset,
          limit: query.limit,
          countOnPage: salesResult.rows.length,
          ...(listPaginationTotal !== undefined ? { total: listPaginationTotal } : {}),
          prevHref:
            query.offset > 0
              ? model.buildPaginationHref({ offset: Math.max(0, query.offset - query.limit) })
              : null,
          nextHref: salesResult.hasNextPage
            ? model.buildPaginationHref({ offset: query.offset + query.limit })
            : null,
        }
      : null;

  return {
    model,
    salesSummary,
    atgAttention,
    departments,
    departmentChoices,
    loadFailed: salesResult.failed,
    boardRows,
    lensesItems: applySalesLensBadges(lenses, salesSummary?.lensCounts ?? null),
    activeFilterCount,
    activeFilterChips: buildSalesActiveFilterChips(sp, {
      ...(query.q ? { q: query.q } : {}),
      ...(deliveryFilter ? { deliveryMode: deliveryFilter } : {}),
      ...(model.departmentFilter.length > 0
        ? {
            departments: model.departmentFilter.map((id) => ({
              id,
              name: departmentChoices.find((choice) => choice.value === id)?.label ?? "Unknown",
            })),
          }
        : {}),
      ...(query.settlement ? { settlement: query.settlement } : {}),
      ...(model.sort ? { sort: model.sort } : {}),
      ...(query.atgAttention ? { atgAttention: query.atgAttention } : {}),
      setupFilter: model.setupFilter,
    }),
    boardPagination,
    listPaginationTotal,
  };
}

/**
 * The ids of the sales the list shows for this query, in its order: what a sale page opened from
 * the list pages through (Previous and Next). The same query as the list, without its summary.
 */
export async function loadSalesListIds(sp: SalesListSearchParams): Promise<string[]> {
  const { query } = buildSalesListPageModel(sp);
  const { rows } = await salesListController.fetch(query);
  return rows.map((row) => toAdminSaleBoardRow(row).saleId);
}
