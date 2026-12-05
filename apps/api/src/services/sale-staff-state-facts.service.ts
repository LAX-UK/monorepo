import type { SaleStaffRead, SaleStaffStateFacts } from "@auction/domain";
import type { ISaleroomPausedReader } from "@auction/persistence/interfaces";
import type { AtgSaleOwnershipSnapshot, Sale } from "@auction/types";
import { toRequiredIsoString } from "@auction/validators";
import { isAtgBiddingClosed } from "./sale-selling-platform.js";

type FactsContext = {
  /** The sale's saleroom session is paused. */
  roomPaused: boolean;
  /** False where the ATG integration is switched off: nothing is polled there. */
  atgSyncEnabled: boolean;
};

type StaffFactsSale = Pick<Sale, "status" | "startTime" | "endTime">;

/**
 * What the staff state rule reads of one sale. A sale ATG owns carries its remote status, so it
 * can never be read without one; every other sale carries only what ATG says of a linked draft.
 * Dates are instants as ISO strings, so the facts cross the API as they are.
 */
export function buildSaleStaffStateFacts(
  sale: StaffFactsSale,
  ownership: AtgSaleOwnershipSnapshot | undefined,
  context: FactsContext,
): SaleStaffStateFacts {
  const startTime = toRequiredIsoString(sale.startTime);
  const base = {
    status: sale.status,
    startTime,
    // A sale with no end time yet ends when it starts, so the facts always read.
    endTime: toRequiredIsoString(sale.endTime, startTime),
    roomPaused: context.roomPaused,
    atgSyncEnabled: context.atgSyncEnabled,
  };
  if (!ownership) return base;
  const atgFacts = {
    // Linked means a link row exists (a pending one counts), as the counts and "needs setup" read
    // it; the ownership rule's own `atgLinked` needs an ATG auction id, which a pending row lacks.
    atgLinked: ownership.atgRemoteStatus !== null,
    atgApprovedAt: ownership.atgApprovedAt ?? null,
    atgClosedAt: ownership.atgClosedAt ?? null,
    atgPublishedAt: ownership.atgPublishedAt ?? null,
    atgLastPolledAt: ownership.atgLastPolledAt ?? null,
    atgHasSyncError: ownership.atgHasSyncError ?? false,
    atgBiddingClosed: isAtgBiddingClosed(ownership),
    atgLotCount: ownership.atgLotCount,
    atgEndedLotCount: ownership.atgEndedLotCount,
    atgSoldLotCount: ownership.atgSoldLotCount,
    atgRemoteCheckedAt: ownership.atgRemoteCheckedAt ?? null,
    atgRemotePublished: ownership.atgRemotePublished ?? null,
    atgRemoteMissingAt: ownership.atgRemoteMissingAt ?? null,
    atgRemoteStartsAt: ownership.atgRemoteStartsAt ?? null,
    atgRemoteEndsAt: ownership.atgRemoteEndsAt ?? null,
  };
  const remote = ownership.atgRemoteStatus;
  if (ownership.sellingPlatform === "atg" && (remote === "published" || remote === "closed")) {
    return { ...base, ...atgFacts, sellingPlatform: "atg", atgRemoteStatus: remote };
  }
  const { sellingPlatform } = ownership;
  return {
    ...base,
    ...atgFacts,
    ...(sellingPlatform === "atg" ? {} : { sellingPlatform }),
    atgRemoteStatus: remote,
  };
}

export interface ISaleStaffStateFactsService {
  /** One entry per sale, from one batched read of the paused rooms; ownership comes from the caller. */
  forSales(
    sales: ReadonlyArray<StaffFactsSale & Pick<Sale, "id">>,
    ownerships: ReadonlyMap<string, AtgSaleOwnershipSnapshot>,
  ): Promise<Map<string, SaleStaffRead>>;
}

export class SaleStaffStateFactsService implements ISaleStaffStateFactsService {
  constructor(
    private readonly pausedRooms: ISaleroomPausedReader | null,
    private readonly atgSyncEnabled: boolean,
  ) {}

  async forSales(
    sales: ReadonlyArray<StaffFactsSale & Pick<Sale, "id">>,
    ownerships: ReadonlyMap<string, AtgSaleOwnershipSnapshot>,
  ): Promise<Map<string, SaleStaffRead>> {
    const liveIds = sales.filter((s) => s.status === "active").map((s) => s.id);
    const paused =
      this.pausedRooms && liveIds.length > 0
        ? await this.pausedRooms.findPausedSaleIds(liveIds)
        : new Set<string>();
    return new Map(
      sales.map((s) => {
        const ownership = ownerships.get(s.id);
        const state = buildSaleStaffStateFacts(s, ownership, {
          roomPaused: paused.has(s.id),
          atgSyncEnabled: this.atgSyncEnabled,
        });
        return [s.id, { state, atgAuctionType: ownership?.atgAuctionType ?? null }] as const;
      }),
    );
  }
}
