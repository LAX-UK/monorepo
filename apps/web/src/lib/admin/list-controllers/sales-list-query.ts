import type { SaleLensId, SaleSettlementFilter } from "@/lib/admin/catalog/sales-lenses";
import type { AdminListQueryBase } from "@/lib/admin/i-admin-list-controller";
import type { AtgAttentionKind } from "@auction/domain";
import type { SaleDeliveryMode } from "@auction/types";

export type SalesListQuery = AdminListQueryBase & {
  /** The tab: the state staff see, or All. */
  lens: SaleLensId;
  /** Ended sales only: how they are settled. */
  settlement?: SaleSettlementFilter | undefined;
  /** Server-side filter: how the sale is sold. */
  delivery?: SaleDeliveryMode | undefined;
  /** Sales filed under these departments (ids of top-level categories). */
  departments?: string[] | undefined;
  /** Drafts only: the drafts still missing lots or a venue. */
  needsSetup?: boolean | undefined;
  /** The sales waiting on one ATG attention item; resolved on the server, for staff who manage ATG. */
  atgAttention?: AtgAttentionKind | undefined;
};
