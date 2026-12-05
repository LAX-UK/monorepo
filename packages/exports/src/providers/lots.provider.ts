import {
  type LotStaffRead,
  STAFF_LOT_OUTCOME_LABEL,
  STAFF_LOT_PHASE_LABEL,
  STAFF_LOT_STATUS_LABEL,
  staffLotStateOf,
} from "@auction/domain";
import type { ILotRepository, ListLotsFilter } from "@auction/persistence";
import type { Lot } from "@auction/types";
import { requireExportAccess } from "./auth.js";
import { summarizeFilters } from "./export-shared.js";
import type { IExportStaffStateReader } from "./ports/staff-state.js";
import type { ExportProvider } from "./types.js";
import { batchedPageRows } from "./types.js";

/**
 * The filters a lots export is asked for: the Lots list's own query, named as the list names it
 * (`q`, `sellerId`, `needsPhotos`). They become repository filters when the export runs.
 */
export type LotsExportFilters = Omit<
  ListLotsFilter,
  | "limit"
  | "offset"
  | "search"
  | "needsPhotos"
  | "sellerLegalEntityId"
  | "staffNow"
  | "resolveImages"
> & {
  q?: string | undefined;
  sellerId?: string | undefined;
  needsPhotos?: "1" | undefined;
  /** Sent by the list; an export is always read as staff see it, so it changes nothing. */
  staffStatus?: "1" | undefined;
};

/**
 * Only staff can export lots, so the status filters are always read as staff see them: a lot that
 * sells on ATG counts by what ATG reports of its sale, as it does on the Lots list.
 */
function repositoryFilter(
  filters: LotsExportFilters,
  now: Date,
): Omit<ListLotsFilter, "limit" | "offset"> {
  const { q, sellerId, needsPhotos, staffStatus: _staffStatus, ...rest } = filters;
  return {
    ...rest,
    ...(q ? { search: q } : {}),
    ...(sellerId ? { sellerLegalEntityId: sellerId } : {}),
    ...(needsPhotos === "1" ? { needsPhotos: true } : {}),
    staffNow: now,
    // An export has no thumbnails to resolve.
    resolveImages: false,
  };
}

/** The word the Lots list shows for a lot: ATG's result for a lot on ATG, else LAX's own status. */
function lotStateLabel(lot: Lot, read: LotStaffRead | undefined, now: Date): string {
  const onAtg = read ? staffLotStateOf(read, now) : null;
  if (onAtg) return STAFF_LOT_PHASE_LABEL[onAtg.phase];
  if (lot.status === "ended") {
    return lot.winnerId ? STAFF_LOT_OUTCOME_LABEL.sold : STAFF_LOT_OUTCOME_LABEL.unsold;
  }
  return STAFF_LOT_STATUS_LABEL[lot.status];
}

export function createLotsProvider(
  lotRepo: ILotRepository,
  staffState: IExportStaffStateReader,
  now: () => Date = () => new Date(),
): ExportProvider<LotsExportFilters> {
  return {
    entityType: "lots",
    authorize(ctx) {
      requireExportAccess(ctx, "lots");
    },
    columns: () => [
      { key: "id", header: "id" },
      { key: "lotNumber", header: "lot_number" },
      { key: "title", header: "title" },
      { key: "status", header: "status" },
      { key: "saleId", header: "sale_id" },
      { key: "sellerLegalEntityId", header: "seller_legal_entity_id" },
      { key: "currentPrice", header: "current_price" },
      { key: "startTime", header: "start_time" },
      { key: "endTime", header: "end_time" },
      { key: "createdAt", header: "created_at" },
      { key: "state", header: "state" },
    ],
    async estimateCount(_ctx, filters) {
      return lotRepo.countMatching(repositoryFilter(filters, now()));
    },
    streamRows(_ctx, filters) {
      // One reading of the clock for the whole run, so the filter and the words agree.
      const at = now();
      const where = repositoryFilter(filters, at);
      return batchedPageRows(
        (offset, limit) => lotRepo.list({ ...where, offset, limit }),
        async (page) => {
          const reads = await staffState.forLots(page);
          return page.map((lot) => ({
            id: lot.id,
            lotNumber: lot.lotNumber ?? "",
            title: lot.title,
            status: lot.status,
            saleId: lot.saleId ?? "",
            sellerLegalEntityId: lot.sellerLegalEntityId ?? "",
            currentPrice: lot.currentPrice,
            startTime: lot.startTime?.toISOString() ?? "",
            endTime: lot.endTime?.toISOString() ?? "",
            createdAt: lot.createdAt.toISOString(),
            state: lotStateLabel(lot, reads.get(lot.id), at),
          }));
        },
      );
    },
    filterSummary: (filters) => summarizeFilters(filters as Record<string, unknown>),
  };
}
