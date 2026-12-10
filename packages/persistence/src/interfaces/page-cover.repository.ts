import type { PageCoverKey, PageCoverPick } from "@auction/types";
import type { DomainEventConnection } from "../lib/domain-event.types.js";

/** A stored cover pick with when and by whom it was last changed. */
export type StoredPageCover = PageCoverPick & { updatedAt: Date; updatedBy: string | null };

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
  /** True when the lot exists and is not deleted. */
  lotExists(lotId: string): Promise<boolean>;
}
