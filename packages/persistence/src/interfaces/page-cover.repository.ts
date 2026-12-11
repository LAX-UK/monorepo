import type { PageCoverKey, PageCoverPick } from "@auction/types";
import type { DomainEventConnection } from "../lib/domain-event.types.js";

/** A stored cover pick with when and by whom it was last changed. */
export type StoredPageCover = PageCoverPick & { updatedAt: Date; updatedBy: string | null };

/** A lot as staff see it when choosing which lot a cover picture credits. */
export type PageCoverCreditLot = {
  id: string;
  title: string;
  lotNumber: number | null;
  saleName: string | null;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  /** True once the lot has a winning bidder. */
  hasWinner: boolean;
};

/** The staff-chosen cover picture of each LAX Bid content page. A page with no row has no pick. */
export interface IPageCoverRepository {
  /** Every stored pick, in the order the pages are listed. */
  findAll(): Promise<StoredPageCover[]>;
  /** Sets the page's pick, replacing any earlier one; `inTransaction` runs in the same write. */
  upsert(
    pick: PageCoverPick,
    actorUserId: string,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<StoredPageCover>;
  /** Removes the page's pick. False when there was none; `inTransaction` runs only when it removed one. */
  remove(
    page: PageCoverKey,
    inTransaction?: (tx: DomainEventConnection) => Promise<void>,
  ): Promise<boolean>;
  /** The lot a cover may credit, as staff identify it; null when it does not exist or is deleted. */
  findCreditLot(lotId: string): Promise<PageCoverCreditLot | null>;
}
