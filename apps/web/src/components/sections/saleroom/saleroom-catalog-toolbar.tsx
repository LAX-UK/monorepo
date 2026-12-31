"use client";

import { SaleroomCatalogStatusChips } from "@/components/sections/saleroom/saleroom-catalog-status-chips";
import type { SaleroomStatusCounts } from "@/lib/marketing/saleroom-status-counts";

type Props = {
  /** Path of the current saleroom (e.g. `/sales/abc/123`). */
  basePath: string;
  /** Lots per status; null when they could not be counted. */
  statusCounts: SaleroomStatusCounts | null;
  withdrawnLotCount: number;
};

export function SaleroomCatalogToolbar({ basePath, statusCounts, withdrawnLotCount }: Props) {
  return (
    <SaleroomCatalogStatusChips
      basePath={basePath}
      layout="strip"
      counts={statusCounts}
      withdrawnLotCount={withdrawnLotCount}
    />
  );
}
