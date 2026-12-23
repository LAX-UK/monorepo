import type { LotStaffRead, SaleStaffRead } from "@auction/domain";
import type {
  ISaleChannelReader,
  ISaleRepository,
  ISaleroomPausedReader,
} from "@auction/persistence/interfaces";
import {
  LotStaffReadService,
  SaleStaffStateFactsService,
  loadDraftOwnerships,
} from "@auction/persistence/lib";
import type { Lot, Sale } from "@auction/types";
import type { IExportStaffStateReader } from "../ports/staff-state.js";

type StaffStateReaderDeps = {
  saleRepo: Pick<ISaleRepository, "findByIds">;
  channelReader: Pick<ISaleChannelReader, "getSaleOwnerships" | "getLotResults">;
  pausedRooms: ISaleroomPausedReader | null;
  /** False where the ATG integration is switched off: nothing is polled there. */
  atgSyncEnabled: boolean;
};

/**
 * The staff state reads the lists use, for an export page. It reuses the list's own read services,
 * so a file is built from the same facts as the screen it came from.
 */
export class ExportStaffStateReader implements IExportStaffStateReader {
  private readonly facts: SaleStaffStateFactsService;
  private readonly lots: LotStaffReadService;

  constructor(private readonly deps: StaffStateReaderDeps) {
    this.facts = new SaleStaffStateFactsService(deps.pausedRooms, deps.atgSyncEnabled);
    this.lots = new LotStaffReadService(deps.channelReader, this.facts);
  }

  async forSales(
    sales: ReadonlyArray<Pick<Sale, "id" | "status" | "startTime" | "endTime">>,
  ): Promise<Map<string, SaleStaffRead>> {
    if (sales.length === 0) return new Map();
    const ownerships = await loadDraftOwnerships(this.deps.channelReader, sales);
    return this.facts.forSales(sales, ownerships);
  }

  async forLots(
    lots: ReadonlyArray<Pick<Lot, "id" | "status" | "saleId">>,
  ): Promise<Map<string, LotStaffRead>> {
    const saleIds = [
      ...new Set(lots.flatMap((l) => (l.status === "draft" && l.saleId ? [l.saleId] : []))),
    ];
    if (saleIds.length === 0) return new Map();
    const sales = await this.deps.saleRepo.findByIds(saleIds);
    return this.lots.forLots(lots, new Map(sales.map((s) => [s.id, s])));
  }
}
