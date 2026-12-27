import {
  SALE_SETTLEMENT_LABELS,
  type SaleSettlementFilter,
} from "@/lib/admin/catalog/sales-lenses";
import type { CatalogActiveFilterChip } from "@/lib/admin/catalog/types";
import { type SearchParams, omitParamsHref } from "@/lib/admin/filter-chips/shared";
import { SALE_LIST_SORT_LABELS, isSaleListSortKey } from "@/lib/admin/sales-list-sort";
import { ATG_ATTENTION_COPY } from "@/lib/admin/sales/atg-attention";
import { deliveryModeShortLabel } from "@/lib/presenters/delivery-mode/delivery-mode-registry";
import type { AtgAttentionKind } from "@auction/domain";
import { searchChipLabel } from "@auction/staff-ui";
import type { SaleDeliveryMode } from "@auction/types";

export function buildSalesActiveFilterChips(
  sp: SearchParams,
  ctx: {
    q?: string;
    deliveryMode?: string;
    /** The departments filtered by, with the names the chip shows. */
    departments?: ReadonlyArray<{ id: string; name: string }>;
    settlement?: SaleSettlementFilter;
    sort?: string;
    setupFilter?: boolean;
    atgAttention?: AtgAttentionKind;
  },
): CatalogActiveFilterChip[] {
  const chips: CatalogActiveFilterChip[] = [];
  const base = "/admin/sales";

  if (ctx.q?.trim()) {
    chips.push({
      id: "q",
      label: searchChipLabel(ctx.q),
      clearHref: omitParamsHref(base, sp, ["q"]),
    });
  }
  if (ctx.setupFilter) {
    chips.push({
      id: "needsSetup",
      label: "Needs setup",
      // A retired Needs setup link names the filter in `lens`; clearing it returns to Drafts.
      clearHref: omitParamsHref(base, { ...sp, lens: "drafts" }, ["needsSetup", "status"]),
    });
  }
  if (ctx.settlement) {
    chips.push({
      id: "settlement",
      label: `Settlement: ${SALE_SETTLEMENT_LABELS[ctx.settlement]}`,
      // A retired Closed or Settled link names the filter in `lens`; clearing it returns to Ended.
      clearHref: omitParamsHref(base, { ...sp, lens: "ended" }, ["settlement", "lifecycle"]),
    });
  }
  if (ctx.deliveryMode?.trim()) {
    const mode = ctx.deliveryMode as SaleDeliveryMode;
    chips.push({
      id: "deliveryMode",
      label: `Delivery: ${deliveryModeShortLabel(mode)}`,
      clearHref: omitParamsHref(base, sp, ["delivery"]),
    });
  }
  if (ctx.departments && ctx.departments.length > 0) {
    chips.push({
      id: "department",
      label: `Department: ${ctx.departments.map((d) => d.name).join(", ")}`,
      clearHref: omitParamsHref(base, sp, ["department"]),
    });
  }
  if (ctx.atgAttention) {
    chips.push({
      id: "atgAttention",
      label: `ATG: ${ATG_ATTENTION_COPY[ctx.atgAttention].chip}`,
      clearHref: omitParamsHref(base, sp, ["atg_attention"]),
    });
  }
  if (ctx.sort) {
    chips.push({
      id: "sort",
      label: `Sort: ${isSaleListSortKey(ctx.sort) ? SALE_LIST_SORT_LABELS[ctx.sort] : ctx.sort}`,
      clearHref: omitParamsHref(base, sp, ["sort"]),
    });
  }

  return chips;
}
