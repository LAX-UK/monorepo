import { AtgEditAlert } from "@/components/admin/atg/atg-edit-alert";
import { LotBidCeilingField } from "@/components/admin/bid-ceiling/lot-bid-ceiling-field";
import { LotDocumentsTabBoard } from "@/components/admin/lot-detail/lot-documents-tab-board";
import { AdminLotForm } from "@/components/admin/lot-form";
import { LotEditFormLayout } from "@/components/admin/lot-form/lot-edit-form-layout";
import { AdminLotMarketingForm } from "@/components/admin/lot-marketing-form";
import { StaffBreadcrumbs } from "@/components/admin/staff/staff-breadcrumbs";
import { CATALOG_FORM_IDS } from "@/lib/admin/catalog-form-ids";
import { loadAdminLotEditPage } from "@/lib/admin/lots/load-lot-edit-page";
import { getServerLotBidCeiling } from "@/lib/data/http/bid-ceiling.server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Suspense } from "react";

function LotEditFormLayoutFallback() {
  return null;
}

type Props = {
  params: Promise<{ id: string }>;
  children: ReactNode;
};

export default async function AdminEditLotLayout({ params, children }: Props) {
  const { id } = await params;
  const page = await loadAdminLotEditPage(id);

  if (page.redirectTo) {
    redirect(page.redirectTo);
  }

  const { auction, canEditCore, isDraft } = page;
  // A live lot's `updatedAt` moves with every bid, so a save there is not guarded by it.
  const loadedUpdatedAt = auction.status === "active" ? undefined : auction.updatedAt.toISOString();
  // Read only when the form that holds the field shows; a failed read leaves the field out.
  const ceiling = canEditCore ? await getServerLotBidCeiling(id) : null;

  return (
    <Suspense fallback={<LotEditFormLayoutFallback />}>
      <LotEditFormLayout
        lotId={id}
        canEditCore={canEditCore}
        title={isDraft ? "Edit draft" : canEditCore ? "Edit lot" : "Edit catalogue copy"}
        description={
          canEditCore
            ? "Each section saves on its own."
            : "The lot is live, so only its catalogue copy and documents can change."
        }
        notice={page.atgSaleId ? <AtgEditAlert saleId={page.atgSaleId} /> : null}
        breadcrumbs={
          <StaffBreadcrumbs
            items={[
              { label: "Lots", href: "/admin/lots" },
              { label: auction.title, href: `/admin/lots/${id}` },
              { label: "Edit" },
            ]}
          />
        }
        {...(canEditCore
          ? {
              auctionSection: (
                <AdminLotForm
                  mode="edit"
                  lotId={id}
                  defaultValues={page.defaultValues}
                  categories={page.categories}
                  sales={page.sales}
                  artists={page.artists}
                  englishOnlyAuctionsLocked={page.englishOnlyAuctionsLocked}
                  htmlFormId={CATALOG_FORM_IDS.lot}
                  showArtistField={false}
                  lotEditSection="auction"
                  loadedUpdatedAt={loadedUpdatedAt}
                  bidCeiling={
                    ceiling?.ok ? (
                      <LotBidCeilingField
                        lotId={id}
                        view={ceiling.view}
                        inSale={Boolean(auction.saleId)}
                      />
                    ) : null
                  }
                />
              ),
            }
          : {})}
        catalogSection={
          <AdminLotMarketingForm
            lotId={id}
            marketingDetails={auction.marketingDetails}
            artists={page.artists}
            artistId={auction.artistId ?? null}
            htmlFormId={CATALOG_FORM_IDS.lotMarketing}
            lotEditSection="catalog"
            loadedUpdatedAt={loadedUpdatedAt}
          />
        }
        documentsSection={<LotDocumentsTabBoard lotId={id} initialDocuments={page.lotDocuments} />}
      />
      {children}
    </Suspense>
  );
}
