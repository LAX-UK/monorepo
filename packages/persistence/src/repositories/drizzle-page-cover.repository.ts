import type { Database } from "@auction/db";
import { lot, pageCover, sale } from "@auction/db/schema";
import { PAGE_COVER_KEYS, type PageCoverKey, type PageCoverPick } from "@auction/types";
import { and, eq, isNull } from "drizzle-orm";
import type {
  IPageCoverRepository,
  PageCoverCreditLot,
  StoredPageCover,
} from "../interfaces/page-cover.repository.js";
import type { DomainEventConnection } from "../lib/domain-event.types.js";

type PageCoverRow = typeof pageCover.$inferSelect;

function phoneCropOf(row: PageCoverRow): PageCoverPick["phoneCrop"] {
  const { phoneCropX, phoneCropY, phoneCropWidth, phoneCropHeight } = row;
  if (phoneCropX === null || phoneCropY === null) return null;
  if (phoneCropWidth === null || phoneCropHeight === null) return null;
  return { x: phoneCropX, y: phoneCropY, width: phoneCropWidth, height: phoneCropHeight };
}

function toStored(row: PageCoverRow): StoredPageCover {
  return {
    pageKey: row.pageKey,
    imageKey: row.imageKey,
    width: row.imageWidth,
    height: row.imageHeight,
    focal: { x: row.focalX, y: row.focalY },
    phoneCrop: phoneCropOf(row),
    look: row.look,
    creditLotId: row.creditLotId,
    alt: row.alt,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}

function toValues(pick: PageCoverPick) {
  return {
    pageKey: pick.pageKey,
    imageKey: pick.imageKey,
    imageWidth: pick.width,
    imageHeight: pick.height,
    focalX: pick.focal.x,
    focalY: pick.focal.y,
    phoneCropX: pick.phoneCrop?.x ?? null,
    phoneCropY: pick.phoneCrop?.y ?? null,
    phoneCropWidth: pick.phoneCrop?.width ?? null,
    phoneCropHeight: pick.phoneCrop?.height ?? null,
    look: pick.look,
    creditLotId: pick.creditLotId,
    alt: pick.alt,
  };
}

/** The cover pictures staff chose for the LAX Bid content pages, one row per page. */
export class DrizzlePageCoverRepository implements IPageCoverRepository {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async findAll(): Promise<StoredPageCover[]> {
    const rows = await this.db.select().from(pageCover);
    return rows
      .map(toStored)
      .sort((a, b) => PAGE_COVER_KEYS.indexOf(a.pageKey) - PAGE_COVER_KEYS.indexOf(b.pageKey));
  }

  async upsert(
    pick: PageCoverPick,
    actorUserId: string,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<StoredPageCover> {
    const values = { ...toValues(pick), updatedAt: this.now(), updatedBy: actorUserId };
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(pageCover)
        .values(values)
        .onConflictDoUpdate({ target: pageCover.pageKey, set: values })
        .returning();
      if (!row) throw new Error(`Page cover ${pick.pageKey} was not stored`);
      await inTransaction?.(tx);
      return toStored(row);
    });
  }

  async remove(
    page: PageCoverKey,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(pageCover)
        .where(eq(pageCover.pageKey, page))
        .returning({ pageKey: pageCover.pageKey });
      if (removed.length === 0) return false;
      await inTransaction?.(tx);
      return true;
    });
  }

  async findCreditLot(lotId: string): Promise<PageCoverCreditLot | null> {
    const [row] = await this.db
      .select({
        id: lot.id,
        title: lot.title,
        lotNumber: lot.lotNumber,
        saleName: sale.title,
        status: lot.status,
        winnerId: lot.winnerId,
      })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .where(and(eq(lot.id, lotId), isNull(lot.deletedAt)))
      .limit(1);
    if (!row) return null;
    const { winnerId, ...rest } = row;
    return { ...rest, hasWinner: winnerId !== null };
  }
}
