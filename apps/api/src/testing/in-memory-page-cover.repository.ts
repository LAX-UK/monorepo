import type {
  IPageCoverRepository,
  PageCoverCreditLot,
  StoredPageCover,
} from "@auction/persistence/interfaces";
import type { DomainEventConnection } from "@auction/persistence/lib";
import { PAGE_COVER_KEYS, type PageCoverKey, type PageCoverPick } from "@auction/types";

/** A page-cover store that lives in memory, so rules are tested without a database. */
export class InMemoryPageCoverRepository implements IPageCoverRepository {
  private readonly rows = new Map<PageCoverKey, StoredPageCover>();
  private readonly lots = new Map<string, PageCoverCreditLot>();
  /** The transaction handed to `inTransaction`; a test double that records nothing. */
  private readonly tx = {} as DomainEventConnection;

  /** A lot staff may credit; a sold lot unless the test says otherwise. */
  addLot(lotId: string, overrides: Partial<PageCoverCreditLot> = {}): void {
    this.lots.set(lotId, {
      id: lotId,
      title: "Untitled (Blue)",
      lotNumber: 12,
      saleName: "Winter sale",
      status: "ended",
      hasWinner: true,
      ...overrides,
    });
  }

  async findAll(): Promise<StoredPageCover[]> {
    return PAGE_COVER_KEYS.flatMap((key) => {
      const row = this.rows.get(key);
      return row ? [row] : [];
    });
  }

  async upsert(
    pick: PageCoverPick,
    actorUserId: string,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<StoredPageCover> {
    const stored = { ...pick, updatedAt: new Date("2026-12-11T10:00:00Z"), updatedBy: actorUserId };
    this.rows.set(pick.pageKey, stored);
    await inTransaction?.(this.tx);
    return stored;
  }

  async remove(
    page: PageCoverKey,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<boolean> {
    if (!this.rows.delete(page)) return false;
    await inTransaction?.(this.tx);
    return true;
  }

  async findCreditLot(lotId: string): Promise<PageCoverCreditLot | null> {
    return this.lots.get(lotId) ?? null;
  }
}
