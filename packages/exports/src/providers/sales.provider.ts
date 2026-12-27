import {
  STAFF_SALE_RUNS_ON_LABEL,
  type SaleStaffRead,
  type StaffSaleBucket,
  saleStaffState,
  staffSaleStateLabel,
} from "@auction/domain";
import type { ISaleRepository, ListSalesFilter } from "@auction/persistence";
import type { Sale } from "@auction/types";
import { requireExportAccess } from "./auth.js";
import { summarizeFilters } from "./export-shared.js";
import type { IExportStaffStateReader } from "./ports/staff-state.js";
import type { ExportProvider } from "./types.js";
import { batchedPageRows } from "./types.js";

/**
 * The filters a sales export is asked for: the Sales list's own query. The staff state and needs
 * setup are named the way the list names them and turned into repository filters when the export
 * runs, so a file holds exactly the sales the list shows for the same tab.
 */
export type SalesExportFilters = Omit<
  ListSalesFilter,
  "limit" | "offset" | "staffState" | "needsSetup"
> & {
  staffState?: StaffSaleBucket | undefined;
  needsSetup?: "1" | undefined;
};

/** A sale the staff rule has no facts for is read as LAX stores it. */
type ExportedSale = Pick<Sale, "id" | "status" | "startTime" | "endTime">;

function repositoryFilter(filters: SalesExportFilters, now: Date) {
  const { staffState, needsSetup, ...rest } = filters;
  return {
    ...rest,
    // Staff export what staff search: a file holds the sales the list shows for the same query.
    searchStaffFields: true,
    ...(staffState ? { staffState: { bucket: staffState, now } } : {}),
    ...(needsSetup === "1" ? { needsSetup: true } : {}),
  };
}

/** The state staff see and where the sale runs: the same rule and words as the Sales list. */
function stateColumns(sale: ExportedSale, read: SaleStaffRead | undefined, now: Date) {
  const state = saleStaffState(
    read?.state ?? {
      status: sale.status,
      startTime: sale.startTime,
      endTime: sale.endTime,
      atgSyncEnabled: true,
    },
    now,
  );
  return { state: staffSaleStateLabel(state), sellsOn: STAFF_SALE_RUNS_ON_LABEL[state.runsOn] };
}

export function createSalesProvider(
  saleRepo: ISaleRepository,
  staffState: IExportStaffStateReader,
  now: () => Date = () => new Date(),
): ExportProvider<SalesExportFilters> {
  return {
    entityType: "sales",
    authorize(ctx) {
      requireExportAccess(ctx, "sales");
    },
    columns: () => [
      { key: "id", header: "id" },
      { key: "title", header: "title" },
      { key: "status", header: "status" },
      { key: "deliveryMode", header: "delivery_mode" },
      { key: "startTime", header: "start_time" },
      { key: "endTime", header: "end_time" },
      { key: "createdAt", header: "created_at" },
      { key: "state", header: "state" },
      { key: "sellsOn", header: "sells_on" },
    ],
    async estimateCount(_ctx, filters) {
      return saleRepo.countMatching(repositoryFilter(filters, now()));
    },
    streamRows(_ctx, filters) {
      // One reading of the clock for the whole run, so the filter and the words agree.
      const at = now();
      const where = repositoryFilter(filters, at);
      return batchedPageRows(
        (offset, limit) => saleRepo.list({ ...where, offset, limit }),
        async (page) => {
          const reads = await staffState.forSales(page);
          return page.map((s) => ({
            id: s.id,
            title: s.title,
            status: s.status,
            deliveryMode: s.deliveryMode,
            startTime: s.startTime?.toISOString() ?? "",
            endTime: s.endTime?.toISOString() ?? "",
            createdAt: s.createdAt.toISOString(),
            ...stateColumns(s, reads.get(s.id), at),
          }));
        },
      );
    },
    filterSummary: (filters) => summarizeFilters(filters as Record<string, unknown>),
  };
}
