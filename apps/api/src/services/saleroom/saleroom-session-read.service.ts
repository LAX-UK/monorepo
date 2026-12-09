import { saleroomSessionLeftOpen } from "@auction/domain";
import type {
  ISaleroomSessionReadService,
  PublicSaleroomSessionStatus,
  SaleroomLotSnapshot,
  SaleroomSessionSnapshot,
  SaleroomSessionStatusRow,
} from "../interfaces/saleroom-service.js";
import { canRunInTheRoom } from "../sale-room-session-tag.js";
import { nextAdvanceableLotId } from "./next-advanceable-lot-id.js";
import type { SaleroomSessionContext } from "./saleroom-session-context.js";

export class SaleroomSessionReadService implements ISaleroomSessionReadService {
  constructor(
    private readonly ctx: SaleroomSessionContext,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getPublicSessionStatus(saleId: string): Promise<PublicSaleroomSessionStatus> {
    const session = await this.ctx.sessionRepo.findBySaleId(saleId);
    if (!session) {
      return { status: "none", currentLotId: null };
    }

    const running = session.status === "live" || session.status === "paused";
    // A room only runs while its sale can host one; a session left over from before is not shown.
    if (running && !(await this.saleCanHostRoom(saleId))) {
      return { status: "none", currentLotId: null };
    }

    const currentLotId = session.currentLotId ?? null;
    const base: PublicSaleroomSessionStatus = {
      status: session.status,
      currentLotId,
    };

    if (!running) return base;

    const lots = await this.ctx.lotRepo.findRunOrderRefsBySaleId(saleId);
    const onBlock = currentLotId ? lots.find((lot) => lot.id === currentLotId) : undefined;
    return {
      ...base,
      nextLotId: nextAdvanceableLotId(lots, currentLotId),
      currentLot: onBlock
        ? { id: onBlock.id, lotNumber: onBlock.lotNumber ?? null, title: onBlock.title }
        : null,
    };
  }

  private async saleCanHostRoom(saleId: string): Promise<boolean> {
    const sale = await this.ctx.saleRepo.findById(saleId);
    return sale != null && canRunInTheRoom(sale);
  }

  async getSessionStatuses(saleIds: readonly string[]): Promise<SaleroomSessionStatusRow[]> {
    const uniqueIds = [...new Set(saleIds.filter(Boolean))];
    if (uniqueIds.length === 0) return [];

    const rows = await this.ctx.sessionRepo.findStatusSummariesBySaleIds(uniqueIds);
    const bySaleId = new Map(rows.map((row) => [row.saleId, row]));
    return uniqueIds.map((saleId) => {
      const row = bySaleId.get(saleId);
      if (!row) {
        return { saleId, status: "none" as const, currentLotId: null };
      }
      return {
        saleId,
        status: row.status,
        currentLotId: row.currentLotId ?? null,
      };
    });
  }

  async getSessionWithRecentEvents(saleId: string): Promise<SaleroomSessionSnapshot> {
    const session = await this.ctx.sessionRepo.findBySaleId(saleId);
    if (!session) {
      return { session: null, events: [], leftOpen: null };
    }
    const events = await this.ctx.sessionRepo.listRecentEvents(session.id);
    return { session, events, leftOpen: await this.leftOpen(session, events[0]?.occurredAt) };
  }

  /** The one domain rule, read for this session; the sale is only fetched while it is open. */
  private async leftOpen(
    session: NonNullable<SaleroomSessionSnapshot["session"]>,
    newestEventAt: Date | undefined,
  ): Promise<SaleroomSessionSnapshot["leftOpen"]> {
    if (session.status !== "live" && session.status !== "paused") return null;
    const sale = await this.ctx.saleRepo.findById(session.saleId);
    if (!sale) return null;
    return saleroomSessionLeftOpen({
      status: session.status,
      lastActivityAt: newestEventAt ?? session.startedAt ?? session.createdAt,
      saleEndTime: sale.endTime,
      now: this.now(),
    });
  }

  async getLotSnapshot(saleId: string, lotId: string): Promise<SaleroomLotSnapshot | null> {
    const lot = await this.ctx.lotRepo.findById(lotId);
    if (!lot || lot.saleId !== saleId) return null;
    return {
      lotId: lot.id,
      status: lot.status,
      currentPrice: lot.currentPrice,
      reservePrice: lot.reservePrice ?? null,
    };
  }
}
