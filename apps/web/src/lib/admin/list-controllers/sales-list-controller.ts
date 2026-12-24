import { firstString, parseListSearchParams } from "@/lib/admin/admin-list-params";
import type { IAdminListController } from "@/lib/admin/i-admin-list-controller";
import { type SaleListSortKey, isSaleListSortKey } from "@/lib/admin/sales-list-sort";
import { parseAtgAttentionKind } from "@/lib/admin/sales/atg-attention";
import type { AdminSaleListRow } from "@/lib/data/http/admin.server";
import { getAdminSalesList } from "@/lib/data/http/admin.server";
import { getAtgAttention } from "@/lib/data/http/atg.server";
import {
  type AtgAttentionKind,
  type StaffSaleBucket,
  staffSaleBucketOfStatus,
} from "@auction/domain";
import { parseStaffPageSize } from "@auction/staff-ui";
import { type SaleDeliveryMode, type SaleStatus, saleDeliveryModes } from "@auction/types";
import type { SaleLifecycleSlug, SalesListQuery } from "./sales-list-query";

export type { SaleLifecycleSlug, SalesListQuery } from "./sales-list-query";

const saleStatuses: SaleStatus[] = ["draft", "scheduled", "active", "ended", "cancelled"];

const saleLifecycleStatuses: Partial<Record<SaleLifecycleSlug, SaleStatus>> = {
  upcoming: "scheduled",
  live: "active",
  closed: "ended",
  settled: "ended",
};

/** The most sales one list page can ask for by id. */
const MAX_ATTENTION_IDS = 100;

async function atgAttentionSaleIds(kind: AtgAttentionKind): Promise<string[]> {
  const read = await getAtgAttention();
  return read.status === "ok" ? read.attention[kind].saleIds.slice(0, MAX_ATTENTION_IDS) : [];
}

export const salesListController: IAdminListController<AdminSaleListRow, SalesListQuery> = {
  id: "sales",
  parseQuery(sp) {
    const base = parseListSearchParams(sp);
    const lifeRaw = firstString(sp.lifecycle)?.trim()?.toLowerCase();
    const life =
      lifeRaw && ["upcoming", "live", "closed", "settled"].includes(lifeRaw as SaleLifecycleSlug)
        ? (lifeRaw as SaleLifecycleSlug)
        : undefined;
    const lifecycleStatus = life ? saleLifecycleStatuses[life] : undefined;
    const st = firstString(sp.status);
    const explicitStatus =
      lifecycleStatus !== undefined
        ? undefined
        : st && st !== "all" && (saleStatuses as readonly string[]).includes(st)
          ? (st as SaleStatus)
          : undefined;
    const status = lifecycleStatus ?? explicitStatus;
    const deliveryRaw = firstString(sp.delivery)?.trim()?.toLowerCase();
    const delivery = (saleDeliveryModes as readonly string[]).includes(deliveryRaw ?? "")
      ? (deliveryRaw as SaleDeliveryMode)
      : undefined;
    const lensRaw = firstString(sp.lens)?.trim()?.toLowerCase();
    const needsSetup = lensRaw === "setup" || firstString(sp.needsSetup) === "1";
    return {
      ...base,
      lifecycle: life,
      status: needsSetup ? "draft" : status,
      delivery,
      needsSetup: needsSetup || undefined,
      atgAttention: parseAtgAttentionKind(firstString(sp.atg_attention)),
      limit: parseStaffPageSize(firstString(sp.limit)),
    };
  },
  async fetch(q) {
    // The sales an attention item names. The attention read is for staff who manage ATG and the
    // API refuses anyone else, so for them (or when it cannot be read) the list is empty.
    const atgIds = q.atgAttention ? await atgAttentionSaleIds(q.atgAttention) : undefined;
    if (atgIds && atgIds.length === 0) {
      return { rows: [], offset: q.offset, limit: q.limit, hasNextPage: false };
    }
    const life = q.lifecycle;
    const settlementStatus =
      life === "closed"
        ? ("unsettled" as const)
        : life === "settled"
          ? ("settled" as const)
          : undefined;

    const p: {
      limit: number;
      offset: number;
      staffState?: StaffSaleBucket;
      q?: string;
      deliveryMode?: SaleDeliveryMode;
      settlementStatus?: "settled" | "unsettled";
      sort?: SaleListSortKey;
      needsSetup?: boolean;
      ids?: readonly string[];
    } = {
      limit: q.limit,
      offset: q.offset,
    };
    // A tab or status names the state staff see, so the server counts a sale ATG runs by its
    // ATG auction and not by its stored draft status.
    if (q.status !== undefined) p.staffState = staffSaleBucketOfStatus(q.status);
    else if (settlementStatus) p.staffState = "ended";
    if (q.q !== undefined && q.q !== "") p.q = q.q;
    if (q.delivery) p.deliveryMode = q.delivery;
    if (settlementStatus) p.settlementStatus = settlementStatus;
    if (isSaleListSortKey(q.sort)) p.sort = q.sort;
    if (q.needsSetup) p.needsSetup = true;
    if (atgIds) p.ids = atgIds;
    const fetchLimit = q.limit + 1;
    const rows = await getAdminSalesList({ ...p, limit: fetchLimit });
    const hasNextPage = rows.length > q.limit;
    const pageRows = hasNextPage ? rows.slice(0, q.limit) : rows;
    return { rows: pageRows, offset: q.offset, limit: q.limit, hasNextPage };
  },
};

export type { SalesListExportFilters } from "../sales-list-export-filters";
export { salesListExportFilters } from "../sales-list-export-filters";
