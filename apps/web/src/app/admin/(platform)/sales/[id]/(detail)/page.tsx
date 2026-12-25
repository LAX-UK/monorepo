import { SaleOverviewTab } from "@/components/admin/sale-detail/tabs/overview-tab";
import { AdminCodeNotice } from "@/components/admin/staff/admin-code-notice";
import { loadAdminSaleOverviewPage } from "@/lib/admin/sales/load-sale-overview-page";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { getServerSaleBidCeiling } from "@/lib/data/http/bid-ceiling.server";
import { SALE_CATALOG_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { ATG_ADMIN_ACCESS, type UserRole, userHasAccessTo } from "@auction/types";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; period?: string }>;
};

export default async function AdminSaleOverviewPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireAdminCapability(SALE_CATALOG_READ_ACCESS, `/admin/sales/${id}`);
  const canManageAtg = userHasAccessTo(user.role as UserRole, user.staffRoles, ATG_ADMIN_ACCESS);
  const [page, bidCeiling] = await Promise.all([
    loadAdminSaleOverviewPage(id, sp.period),
    getServerSaleBidCeiling(id),
  ]);

  return (
    <>
      <AdminCodeNotice code={sp.notice} />
      <SaleOverviewTab
        saleId={page.saleId}
        sale={page.sale}
        lots={page.lots}
        registrationCount={page.registrationCount}
        pendingRegistrationCount={page.pendingRegistrationCount}
        connectRequiredByLotId={page.connectRequiredByLotId}
        activityEvents={page.activityEvents}
        metrics={page.metrics}
        attention={page.attention}
        kpiTrends={page.kpiTrends}
        kpiPeriodDays={page.kpiPeriodDays}
        atgCard={page.atgCard}
        canManageAtg={canManageAtg}
        bidCeiling={bidCeiling.ok ? bidCeiling.view : null}
      />
    </>
  );
}
