import type { LotStaffRead } from "@auction/domain";
import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import type { Lot, Sale } from "@auction/types";
import { loadDraftOwnerships } from "./sale-selling-platform.js";
import type { ISaleStaffStateFactsService } from "./sale-staff-state-facts.service.js";

type StaffReadLot = Pick<Lot, "id" | "status" | "saleId">;
type StaffReadSale = Pick<Sale, "id" | "status" | "startTime" | "endTime">;

export interface ILotStaffReadService {
  /**
   * What the staff state rule reads of each lot that is on ATG: the facts of its sale and what ATG
   * reported of the lot. Only draft lots sent to ATG, in a sale ATG owns, have an entry. Staff
   * reads only; never on a public read.
   */
  forLots(
    lots: readonly StaffReadLot[],
    salesById: ReadonlyMap<string, StaffReadSale>,
  ): Promise<Map<string, LotStaffRead>>;
}

/** Three batched reads for the whole page, whatever its size: ownership, sale facts and results. */
export class LotStaffReadService implements ILotStaffReadService {
  constructor(
    private readonly channelReader: Pick<
      ISaleChannelReader,
      "getSaleOwnerships" | "getLotResults"
    > | null,
    private readonly saleFacts: ISaleStaffStateFactsService,
  ) {}

  async forLots(
    lots: readonly StaffReadLot[],
    salesById: ReadonlyMap<string, StaffReadSale>,
  ): Promise<Map<string, LotStaffRead>> {
    const draftLots = lots.filter((l) => l.status === "draft" && l.saleId);
    const sales = [...new Set(draftLots.map((l) => l.saleId as string))].flatMap((id) => {
      const found = salesById.get(id);
      return found ? [found] : [];
    });
    const ownerships = await loadDraftOwnerships(this.channelReader, sales);
    const owned = sales.filter((s) => ownerships.get(s.id)?.sellingPlatform === "atg");
    if (!this.channelReader || owned.length === 0) return new Map();

    const [reads, results] = await Promise.all([
      this.saleFacts.forSales(owned, ownerships),
      this.channelReader.getLotResults(owned.map((s) => s.id)),
    ]);
    const read = new Map<string, LotStaffRead>();
    for (const lot of draftLots) {
      const facts = lot.saleId ? reads.get(lot.saleId) : undefined;
      const result = results.get(lot.id);
      // A lot never sent to ATG has no result, and stays the draft it is.
      if (facts && result) {
        read.set(lot.id, {
          sale: facts.state,
          outcome: result.outcome,
          hammerPrice: result.hammerPrice,
          numberOfBids: result.numberOfBids,
        });
      }
    }
    return read;
  }
}
