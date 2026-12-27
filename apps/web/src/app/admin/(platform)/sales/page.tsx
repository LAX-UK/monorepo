import { SalesStaffList } from "@/components/admin/sales/sales-staff-list";
import { loadAdminSalesListPage } from "@/lib/admin/sales/load-sales-list-page";
import {
  salePanelRedirect,
  salesAttention,
  salesFilterChips,
  salesLegacyViewRedirect,
  salesListHref,
  salesMetrics,
  salesRangeSummary,
  salesViews,
  toSalesStaffRows,
} from "@/lib/admin/sales/sales-staff-list.vm";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import {
  LOTS_ACCESS,
  SALES_ACCESS,
  SALE_CATALOG_READ_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { ATG_ADMIN_ACCESS, type UserRole, userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sales",
  "Plan, publish, and manage auctions.",
);

type SalesSearch = Record<string, string | undefined>;

export default async function AdminSalesPage({
  searchParams,
}: {
  searchParams: Promise<SalesSearch>;
}) {
  const user = await requireAdminCapability(SALE_CATALOG_READ_ACCESS, "/admin/sales");
  const canManageSales = userHasAccessTo(user.role as UserRole, user.staffRoles, SALES_ACCESS);
  const canSetUp = userHasAccessTo(user.role as UserRole, user.staffRoles, LOTS_ACCESS);
  const canManageAtg = userHasAccessTo(user.role as UserRole, user.staffRoles, ATG_ADMIN_ACCESS);
  const sp = await searchParams;
  // The sale panel is gone: an old shared `?sale=` link opens the sale's page.
  const panelRedirect = salePanelRedirect(sp);
  if (panelRedirect) redirect(panelRedirect);
  // Old lens, lifecycle and status values move to their current form once, here.
  const legacyRedirect = salesLegacyViewRedirect(sp);
  if (legacyRedirect) redirect(legacyRedirect);
  const page = await loadAdminSalesListPage(sp, { canManageAtg });
  const { model, salesSummary, loadFailed, boardRows, lensesItems, listPaginationTotal } = page;
  const { query } = model;
  const hasNextPage = page.boardPagination?.nextHref != null;

  return (
    <SalesStaffList
      rows={toSalesStaffRows(boardRows, {
        now: new Date(),
        departmentOf: (categoryId) => page.departments.get(categoryId),
      })}
      search={sp}
      views={salesViews(lensesItems)}
      activeLens={model.activeLensId}
      attention={salesAttention(sp, salesSummary, page.atgAttention, canSetUp)}
      metrics={salesMetrics(sp, salesSummary)}
      filterChips={salesFilterChips(page.activeFilterChips)}
      pageSize={query.limit}
      pagination={
        boardRows.length > 0
          ? {
              summary: salesRangeSummary(query.offset, boardRows.length, listPaginationTotal),
              prevHref:
                query.offset > 0
                  ? salesListHref(sp, { offset: Math.max(0, query.offset - query.limit) })
                  : null,
              nextHref: hasNextPage
                ? salesListHref(sp, { offset: query.offset + query.limit })
                : null,
            }
          : null
      }
      canManageSales={canManageSales}
      exportFilters={model.exportFilters}
      loadFailed={loadFailed}
      filtered={model.hasListFilters}
      departmentOptions={page.departmentChoices}
      settlement={query.settlement ?? null}
      nextSaleStartsAt={salesSummary?.nextSaleStartsAt ?? null}
    />
  );
}
