import { isSaleLiveish } from "@/components/admin/sale-detail/sale-detail-helpers";
import { SaleDetailShell } from "@/components/admin/sale-detail/sale-detail-shell";
import { adminSaleHref } from "@/lib/admin/catalog-route-helpers";
import { computeSaleDetailReadiness } from "@/lib/admin/compute-sale-detail-readiness";
import {
  loadSaleConnectRequiredByLotId,
  loadSaleSellersWithoutPayouts,
} from "@/lib/admin/connect-readiness";
import { countSaleOverviewAttentionRows } from "@/lib/admin/detail-board/merge-sale-overview-attention";
import { requestListQuery } from "@/lib/admin/list-record-pager.server";
import {
  loadAdminSaleDetail,
  loadAdminSalePendingRegistrationCount,
  loadAdminSaleRegistrationCount,
} from "@/lib/admin/load-sale-detail";
import { loadSalesListIds } from "@/lib/admin/sales/load-sales-list-page";
import { saleAtgActionFacts } from "@/lib/admin/sales/sale-atg-actions";
import { saleHeaderStatus, staffSaleStateOf } from "@/lib/admin/sales/sale-staff-state-of";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { getAdminExpectedGuests } from "@/lib/data/http/admin-expected-guests.server";
import { getAdminSaleAttention } from "@/lib/data/http/admin-sale-attention.server";
import { getAdminTelephoneBookings } from "@/lib/data/http/admin.server";
import { getAtgSaleSellingSummary } from "@/lib/data/http/atg.server";
import { getServerSaleDocuments } from "@/lib/data/http/sale-documents.server";
import { buildSaleOverviewAttentionRows } from "@/lib/data/view-models/sale-overview.vm";
import { SALES_ACCESS, SALE_CATALOG_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { loadListRecordPager } from "@auction/staff-ui";
import { type UserRole, userHasAccessTo } from "@auction/types";
import { isSaleroomDeliveryMode, toRequiredIsoString } from "@auction/validators";
import type { ReactNode } from "react";

type Props = {
  params: Promise<{ id: string }>;
  children: ReactNode;
};

export default async function AdminSaleDetailLayout({ params, children }: Props) {
  const { id } = await params;
  const user = await requireAdminCapability(SALE_CATALOG_READ_ACCESS, `/admin/sales/${id}`);
  const canManageSales = userHasAccessTo(user.role as UserRole, user.staffRoles, SALES_ACCESS);
  const bundle = await loadAdminSaleDetail(id);
  const isSaleroom = isSaleroomDeliveryMode(bundle.sale.deliveryMode);
  const [
    registrationCount,
    pendingRegistrationCount,
    documents,
    connectRequiredByLotId,
    pendingTelephoneBookings,
    attention,
    selling,
    pager,
  ] = await Promise.all([
    canManageSales ? loadAdminSaleRegistrationCount(id, bundle.sale) : Promise.resolve(null),
    canManageSales ? loadAdminSalePendingRegistrationCount(id, bundle.sale) : Promise.resolve(null),
    getServerSaleDocuments(id).catch(() => []),
    loadSaleConnectRequiredByLotId(id),
    isSaleroom && canManageSales
      ? getAdminTelephoneBookings(id, "requested").catch(() => [])
      : Promise.resolve([]),
    getAdminSaleAttention(id).catch(() => null),
    canManageSales ? getAtgSaleSellingSummary(bundle.sale) : Promise.resolve(null),
    // Opened from the sales list: Previous and Next through that list.
    requestListQuery().then((listQuery) =>
      loadListRecordPager({
        listQuery,
        currentId: id,
        recordHref: adminSaleHref,
        loadIds: loadSalesListIds,
      }),
    ),
  ]);
  const now = new Date();
  const stored = {
    status: bundle.sale.status,
    startTimeIso: toRequiredIsoString(bundle.sale.startTime),
    endTimeIso: bundle.sale.endTime ? toRequiredIsoString(bundle.sale.endTime) : null,
  };
  const staffState = staffSaleStateOf(bundle.staff, stored, now);
  const atg = saleAtgActionFacts(
    staffState.state,
    staffState.facts,
    bundle.sale.atgWhiteLabelUrl,
    now,
  );

  const sellersWithoutPayouts =
    bundle.sale.status === "draft"
      ? await loadSaleSellersWithoutPayouts(bundle.lots, connectRequiredByLotId)
      : [];
  const liveish = isSaleLiveish(bundle.sale);
  const pendingRegs =
    liveish && pendingRegistrationCount != null && pendingRegistrationCount > 0
      ? pendingRegistrationCount
      : null;
  // A sale ATG owns is set up on ATG's side: it has no setup checklist to finish here.
  const draftSetupReadiness = atg
    ? null
    : computeSaleDetailReadiness({
        saleId: id,
        sale: bundle.sale,
        lots: bundle.lots,
        pendingRegistrationCount: pendingRegs,
        connectRequiredByLotId,
        sellersWithoutPayouts,
      });

  const deleteBlockers =
    bundle.sale.status === "draft" || bundle.sale.status === "scheduled"
      ? (bundle.deleteEligibility?.blockers ?? [])
      : [];
  const overviewAttentionCount = countSaleOverviewAttentionRows(
    buildSaleOverviewAttentionRows({
      saleId: id,
      readiness: draftSetupReadiness,
      deleteBlockers,
      pendingRegistrationCount: pendingRegs,
      attention,
    }),
  );

  const linkedEvent =
    isSaleroom && liveish ? await getAdminExpectedGuests(id).catch(() => null) : null;

  return (
    <SaleDetailShell
      saleId={id}
      bundle={bundle}
      registrationCount={registrationCount}
      pendingRegistrationCount={pendingRegistrationCount}
      pendingTelephoneBookingCount={pendingTelephoneBookings.length}
      documentCount={documents.length}
      canManageSales={canManageSales}
      connectRequiredByLotId={connectRequiredByLotId}
      draftSetupReadiness={draftSetupReadiness}
      overviewAttentionCount={overviewAttentionCount}
      selling={selling}
      atg={atg}
      stateStatus={saleHeaderStatus(bundle.staff, stored, now)}
      pager={pager}
      linkedEventSlug={linkedEvent?.eventSlug ?? null}
      linkedEventTitle={linkedEvent?.eventTitle ?? null}
    >
      {children}
    </SaleDetailShell>
  );
}
