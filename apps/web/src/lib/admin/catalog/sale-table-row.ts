import type { SaleListSortKey } from "@/lib/admin/sales-list-sort";
import type { SaleStaffRead } from "@auction/domain";
import type { AtgDistribution, SaleDeliveryMode, SaleStatus } from "@auction/types";

export type AdminSaleBoardRow = {
  saleId: string;
  title: string;
  status: SaleStatus;
  lotCount: number;
  coverImageUrl: string | null;
  deliveryMode: SaleDeliveryMode;
  typeLabel: string;
  startTimeIso: string;
  /** @deprecated Prefer startTimeIso with AdminTableDateTimeCell in tables */
  startTimeLabel: string;
  endTimeIso: string | null;
  /** @deprecated Prefer endTimeIso with AdminTableDateTimeCell in tables */
  endTimeLabel: string;
  sparklineValues: number[];
  canDelete: boolean;
  /** Test sale: hidden from the public and never announced. */
  isTest?: boolean;
  createdAtIso: string;
  /** The sale's category, whose name is its department. */
  categoryId?: string;
  /** What the staff state rule reads; absent when the API sent none. */
  staff?: SaleStaffRead;
  /** Where ATG lists the auction; a private test says so on the row. */
  atgDistribution?: AtgDistribution;
  /** The sale's page on LAX Auctions, once staff have entered it. */
  atgWhiteLabelUrl?: string;
};

export type SaleColumnSortConfig = {
  current?: string | undefined;
  hrefs: Record<SaleListSortKey, string>;
};
