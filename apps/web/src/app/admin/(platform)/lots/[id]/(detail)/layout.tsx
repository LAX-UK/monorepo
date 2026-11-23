import { LotDetailShell } from "@/components/admin/lot-detail/lot-detail-shell";
import { adminLotHref } from "@/lib/admin/catalog-route-helpers";
import { computeLotDetailReadiness } from "@/lib/admin/compute-lot-detail-readiness";
import { loadLotConnectRequired } from "@/lib/admin/connect-readiness";
import { requestListQuery } from "@/lib/admin/list-record-pager.server";
import { loadAdminLotDetail } from "@/lib/admin/load-lot-detail";
import { loadLotsListIds } from "@/lib/admin/lots/load-lots-list-page";
import { loadLotSellerProceeds } from "@/lib/admin/seller-proceeds/load-lot-seller-proceeds";
import { withdrawalsListController } from "@/lib/admin/withdrawals-list-controller";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { getLotReofferBundle } from "@/lib/data/http/admin-reoffers.server";
import { getAtgLotSellingSummaries } from "@/lib/data/http/atg.server";
import { getServerLaxArtReturn } from "@/lib/data/http/lax-art-return.server";
import { getServerLotDocuments } from "@/lib/data/http/lot-documents.server";
import { getServerLotBids } from "@/lib/data/http/lots.server";
import {
  LOTS_ACCESS,
  LOTS_READ_ACCESS,
  SALES_ACCESS,
  WITHDRAWAL_DECISION_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { loadListRecordPager } from "@auction/staff-ui";
import { type UserRole, userHasAccessTo } from "@auction/types";
import type { ReactNode } from "react";

type Props = {
  params: Promise<{ id: string }>;
  children: ReactNode;
};

export default async function AdminLotDetailLayout({ params, children }: Props) {
  const { id } = await params;
  const user = await requireAdminCapability(LOTS_READ_ACCESS, `/admin/lots/${id}`);
  const role = user.role as UserRole;
  const staffRoles = user.staffRoles;
  const canManageCatalog = userHasAccessTo(role, staffRoles, LOTS_ACCESS);
  const canManageAuction = userHasAccessTo(role, staffRoles, SALES_ACCESS);
  const canDecideWithdrawals = userHasAccessTo(role, staffRoles, WITHDRAWAL_DECISION_ACCESS);
  const [
    bundle,
    bids,
    documents,
    connectRequired,
    withdrawalTasks,
    selling,
    laxArtReturn,
    reoffers,
    sellerProceeds,
    pager,
  ] = await Promise.all([
    loadAdminLotDetail(id),
    getServerLotBids(id, 100).catch(() => []),
    getServerLotDocuments(id).catch(() => []),
    loadLotConnectRequired(id),
    canDecideWithdrawals
      ? withdrawalsListController.fetch().then(
          (result) => result.tasks,
          () => [],
        )
      : Promise.resolve([]),
    canManageAuction
      ? getAtgLotSellingSummaries([id]).then((rows) => rows.get(id) ?? null)
      : Promise.resolve(null),
    canManageAuction ? getServerLaxArtReturn(id) : Promise.resolve(null),
    getLotReofferBundle(id),
    loadLotSellerProceeds(id, user),
    // Opened from the lots list: Previous and Next through that list.
    requestListQuery().then((listQuery) =>
      loadListRecordPager({
        listQuery,
        currentId: id,
        recordHref: adminLotHref,
        loadIds: loadLotsListIds,
      }),
    ),
  ]);

  const publishReadiness = computeLotDetailReadiness({
    lotId: id,
    auction: bundle.auction,
    context: bundle.context,
    connectRequired,
  });
  const withdrawal = withdrawalTasks.find((task) => task.targetLotId === id);

  return (
    <LotDetailShell
      lotId={id}
      bundle={bundle}
      bidCount={bids.length}
      documentCount={documents.length}
      canManageCatalog={canManageCatalog}
      canManageAuction={canManageAuction}
      canDecideWithdrawals={canDecideWithdrawals}
      withdrawalRequestedAt={withdrawal ? new Date(withdrawal.createdAt).toISOString() : null}
      connectRequired={connectRequired}
      publishReadiness={publishReadiness}
      selling={selling}
      laxArtReturn={laxArtReturn}
      reoffers={reoffers}
      pager={pager}
      heldPayout={
        sellerProceeds.notice
          ? { notice: sellerProceeds.notice, record: sellerProceeds.record }
          : null
      }
    >
      {children}
    </LotDetailShell>
  );
}
