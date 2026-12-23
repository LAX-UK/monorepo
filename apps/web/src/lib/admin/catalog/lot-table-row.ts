import type { AdminTableMoneyDisplay } from "@/lib/admin/format-admin-table-money";
import type { LotStaffRead } from "@auction/domain";
import type { LotAuctionType, LotStatus, SaleDeliveryMode, SaleStatus } from "@auction/types";

export type AdminLotTableRow = {
  id: string;
  title: string;
  lotNumber: number | null;
  thumbnailUrl: string | null;
  estimateDisplay: AdminTableMoneyDisplay;
  imageCount: number;
  artistLabel: string | null;
  saleId: string | null;
  saleTitle: string | null;
  saleStatus: SaleStatus | null;
  saleDeliveryMode: SaleDeliveryMode | null;
  auctionType: LotAuctionType;
  status: LotStatus;
  endTimeIso: string;
  /** @deprecated Prefer endTimeIso with AdminTableDateTimeCell in tables; kept for mobile cards */
  endTimeLabel: string;
  hammerDisplay: AdminTableMoneyDisplay;
  canDelete: boolean;
  /** Ended with a winning bid (list rows carry no buyer, only this flag). */
  hasWinner: boolean;
  createdAtIso: string;
  /** Where the lot sits in its sale's featured lots (1 is first); null when it is not featured. */
  featuredRank: number | null;
  /** How many lots its sale features: the list is full at 12. */
  saleFeaturedCount: number;
  /** A lot on ATG: what the staff state rule reads of it. */
  staff?: LotStaffRead;
};

export type LotColumnSortConfig = {
  current?: string | undefined;
  hrefs: Pick<
    Record<import("@/lib/admin/lots-list-sort").LotListSortKey, string>,
    "createdDesc" | "endingAsc" | "hammerDesc" | "endedDesc"
  >;
};
