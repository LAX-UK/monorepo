import "server-only";

import { loadAdminSaleDetail } from "@/lib/admin/load-sale-detail";
import type { CoverLotOption, CoverView } from "@/lib/admin/sale-cover/cover-view";
import { coverHomeFacts } from "@/lib/admin/sale-cover/featured-lot-issues";
import type { CoverHomeFacts } from "@/lib/admin/sale-cover/featured-lot-report";
import { getAdminSaleCover } from "@/lib/data/http/admin-sale-cover.server";
import type { SaleStatus } from "@auction/types";
import { notFound } from "next/navigation";

export type SaleCoverPageModel = {
  saleId: string;
  saleTitle: string;
  saleStatus: SaleStatus;
  /** What the visibility rules say about the sale's lots, worked out here so the browser need not. */
  homeFacts: CoverHomeFacts;
  view: CoverView;
  lots: CoverLotOption[];
};

/** Data/composition boundary for `/admin/sales/[id]/cover`. A failed read throws to the tab's error state. */
export async function loadAdminSaleCoverPage(saleId: string): Promise<SaleCoverPageModel> {
  const [bundle, view] = await Promise.all([
    loadAdminSaleDetail(saleId),
    getAdminSaleCover(saleId),
  ]);
  if (!view) notFound();
  const lots = [...bundle.lots]
    .sort(
      (a, b) => (a.lotNumber ?? Number.MAX_SAFE_INTEGER) - (b.lotNumber ?? Number.MAX_SAFE_INTEGER),
    )
    .map((lot) => ({
      id: lot.id,
      lotNumber: lot.lotNumber ?? null,
      title: lot.title,
      images: lot.images,
      dimensions: lot.dimensions ?? null,
    }));
  const { isTest, sellingPlatform, atgDistribution } = bundle.sale;
  return {
    saleId,
    saleTitle: bundle.sale.title,
    saleStatus: bundle.sale.status,
    homeFacts: coverHomeFacts(
      {
        status: bundle.sale.status,
        isTest: isTest ?? null,
        sellingPlatform: sellingPlatform ?? null,
        atgDistribution: atgDistribution ?? null,
      },
      bundle.lots,
    ),
    view,
    lots,
  };
}
