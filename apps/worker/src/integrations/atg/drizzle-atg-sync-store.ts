import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import { artistProfile, atgAuctionLink, atgLotLink, lot, sale } from "@auction/db/schema";
import {
  type AtgAuctionType,
  type AtgDistribution,
  DEFAULT_ATG_SALE_SETTINGS,
  type SaleStatus,
} from "@auction/types";
import { and, asc, count, eq, gt, gte, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import type { IWorkerDomainEventSink } from "../../interfaces/worker-domain-event-sink.js";
import type { AtgRemoteLot } from "./atg-gateway.js";
import { AtgListingEvents } from "./atg-listing-events.js";
import type { AtgAuctionLinkPatch, AtgLotLinkPatch, AtgSyncStore } from "./atg-sync-store.js";
import type {
  AtgAuctionLink,
  AtgLotLink,
  AtgRemoteStatus,
  AtgSaleOwnershipSnapshot,
  AtgSaleSnapshot,
} from "./atg-types.js";

const LIVE_STATUSES: AtgRemoteStatus[] = ["created", "approved", "published"];

function money(value: number | null): string | null {
  return value == null ? null : value.toFixed(2);
}

function toAuctionLink(row: typeof atgAuctionLink.$inferSelect): AtgAuctionLink {
  return {
    saleId: row.saleId,
    atgAuctionId: row.atgAuctionId,
    remoteStatus: row.remoteStatus as AtgRemoteStatus,
    payloadHash: row.payloadHash,
    lastSyncedAt: row.lastSyncedAt,
    approvedAt: row.atgApprovedAt,
    closedAt: row.closedAt,
    lastError: row.lastError,
    remoteMissingAt: row.remoteMissingAt,
  };
}

function toLotLink(row: typeof atgLotLink.$inferSelect): AtgLotLink {
  return {
    lotId: row.lotId,
    saleId: row.saleId,
    atgLotId: row.atgLotId,
    imageNames: row.imageNames,
    payloadHash: row.payloadHash,
    lockedFieldsHash: row.lockedFieldsHash,
    numberOfBids: row.numberOfBids ?? 0,
    sold: row.sold === true,
  };
}

export class DrizzleAtgSyncStore implements AtgSyncStore {
  private readonly listing: AtgListingEvents;

  constructor(
    private readonly db: Database,
    domainEvents: IWorkerDomainEventSink,
  ) {
    this.listing = new AtgListingEvents(domainEvents);
  }

  async recordSaleListing(saleId: string): Promise<void> {
    await this.db.transaction((tx) => this.listing.saleListed(tx, saleId));
  }

  async loadSale(saleId: string): Promise<AtgSaleSnapshot | null> {
    const [row] = await this.db
      .select({
        sale,
        auctionType: atgAuctionLink.auctionType,
        distribution: atgAuctionLink.distribution,
      })
      .from(sale)
      .leftJoin(atgAuctionLink, eq(atgAuctionLink.saleId, sale.id))
      .where(and(eq(sale.id, saleId), saleNotDeleted()))
      .limit(1);
    if (!row) return null;
    const saleRow = row.sale;

    const lotRows = await this.db
      .select({ lot, artistName: artistProfile.displayName })
      .from(lot)
      .leftJoin(artistProfile, eq(artistProfile.id, lot.artistId))
      .where(and(eq(lot.saleId, saleId), lotNotDeleted(), ne(lot.status, "cancelled")))
      .orderBy(sql`${lot.lotNumber} asc nulls last`, asc(lot.createdAt));

    return {
      id: saleRow.id,
      title: saleRow.title,
      description: saleRow.description,
      terms: saleRow.terms,
      startTime: saleRow.startTime,
      endTime: saleRow.endTime,
      timeZone: saleRow.timeZone,
      saleStatus: saleRow.status as SaleStatus,
      buyerPremiumRate: saleRow.buyerPremiumRate,
      buyerPremiumTiers: saleRow.buyerPremiumTiers,
      locationAddressLine1: saleRow.locationAddressLine1,
      locationAddressLine2: saleRow.locationAddressLine2,
      locationCity: saleRow.locationCity,
      locationPostcode: saleRow.locationPostcode,
      locationCountry: saleRow.locationCountry,
      cancelled: saleRow.status === "cancelled",
      updatedAt: saleRow.updatedAt,
      atgSettings: {
        auctionType:
          (row.auctionType as AtgAuctionType | null) ?? DEFAULT_ATG_SALE_SETTINGS.auctionType,
        distribution:
          (row.distribution as AtgDistribution | null) ?? DEFAULT_ATG_SALE_SETTINGS.distribution,
      },
      lots: lotRows.map(({ lot: row, artistName }) => ({
        id: row.id,
        lotNumber: row.lotNumber,
        title: row.title,
        description: row.description,
        medium: row.medium,
        dimensions: row.dimensions,
        artistName: artistName ?? null,
        images: row.images,
        startingPrice: row.startingPrice,
        reservePrice: row.reservePrice,
        buyNowPrice: row.buyNowPrice,
        // A lot without its own premium charges the sale's, which is what ATG is sent.
        buyerPremiumRate: row.buyerPremiumRate ?? saleRow.buyerPremiumRate,
        endTime: row.endTime,
        marketingDetails: row.marketingDetails,
        updatedAt: row.updatedAt,
      })),
    };
  }

  async loadOwnershipState(saleId: string): Promise<AtgSaleOwnershipSnapshot | null> {
    const [row] = await this.db
      .select({
        saleStatus: sale.status,
        remoteStatus: atgAuctionLink.remoteStatus,
        atgAuctionId: atgAuctionLink.atgAuctionId,
      })
      .from(sale)
      .leftJoin(atgAuctionLink, eq(atgAuctionLink.saleId, sale.id))
      .where(and(eq(sale.id, saleId), saleNotDeleted()))
      .limit(1);
    if (!row) return null;
    const [soldRow] = await this.db
      .select({ n: count() })
      .from(atgLotLink)
      .where(and(eq(atgLotLink.saleId, saleId), eq(atgLotLink.sold, true)));
    const sold = Number(soldRow?.n ?? 0);
    return {
      saleStatus: row.saleStatus as SaleStatus,
      atgRemoteStatus: row.remoteStatus as AtgRemoteStatus | null,
      atgLinked: Boolean(row.atgAuctionId),
      atgSoldLotCount: sold,
    };
  }

  async getAuctionLink(saleId: string): Promise<AtgAuctionLink | null> {
    const [row] = await this.db
      .select()
      .from(atgAuctionLink)
      .where(eq(atgAuctionLink.saleId, saleId))
      .limit(1);
    return row ? toAuctionLink(row) : null;
  }

  async saveAuctionLink(saleId: string, patch: AtgAuctionLinkPatch): Promise<void> {
    const { approvedAt, ...rest } = patch;
    const columns = { ...rest, ...(approvedAt ? { atgApprovedAt: approvedAt } : {}) };
    await this.db
      .insert(atgAuctionLink)
      .values({ saleId, ...columns })
      .onConflictDoUpdate({
        target: atgAuctionLink.saleId,
        set: { ...columns, updatedAt: new Date() },
      });
  }

  async listLotLinks(saleId: string): Promise<AtgLotLink[]> {
    const rows = await this.db.select().from(atgLotLink).where(eq(atgLotLink.saleId, saleId));
    return rows.map(toLotLink);
  }

  async getLotLink(lotId: string): Promise<AtgLotLink | null> {
    const [row] = await this.db
      .select()
      .from(atgLotLink)
      .where(eq(atgLotLink.lotId, lotId))
      .limit(1);
    return row ? toLotLink(row) : null;
  }

  async findLotLinks(lotIds: string[]): Promise<AtgLotLink[]> {
    if (lotIds.length === 0) return [];
    const rows = await this.db.select().from(atgLotLink).where(inArray(atgLotLink.lotId, lotIds));
    return rows.map(toLotLink);
  }

  async insertLotLink(
    link: Pick<AtgLotLink, "lotId" | "saleId" | "atgLotId"> & {
      payloadHash: string;
      lockedFieldsHash: string;
    },
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Ahead of the insert, so a listing running at the same moment sees this lot or is seen by it.
      await this.listing.lockSale(tx, link.saleId);
      await tx.insert(atgLotLink).values(link);
      await this.listing.lotListed(tx, link);
    });
  }

  async updateLotLink(lotId: string, patch: AtgLotLinkPatch): Promise<void> {
    await this.db
      .update(atgLotLink)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(atgLotLink.lotId, lotId));
  }

  async deleteLotLink(lotId: string): Promise<void> {
    await this.db.delete(atgLotLink).where(eq(atgLotLink.lotId, lotId));
  }

  async applyRemoteLots(saleId: string, lots: AtgRemoteLot[], polledAt: Date): Promise<void> {
    if (lots.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const remote of lots) {
        await tx
          .update(atgLotLink)
          .set({
            currentMaxBid: money(remote.currentMaxBid),
            numberOfBids: remote.numberOfBids,
            sold: remote.sold,
            hammerPrice: money(remote.hammerPrice),
            winningBidderId: remote.winningBidderId,
            status: remote.status == null ? null : String(remote.status),
            lastPolledAt: polledAt,
            updatedAt: polledAt,
          })
          .where(and(eq(atgLotLink.saleId, saleId), eq(atgLotLink.atgLotId, remote.atgLotId)));
      }
    });
  }

  async listActiveAuctionLinks(closedSince: Date): Promise<AtgAuctionLink[]> {
    const rows = await this.db
      .select({ link: atgAuctionLink })
      .from(atgAuctionLink)
      .innerJoin(sale, eq(sale.id, atgAuctionLink.saleId))
      .where(
        and(
          saleNotDeleted(),
          isNotNull(atgAuctionLink.atgAuctionId),
          or(
            inArray(atgAuctionLink.remoteStatus, LIVE_STATUSES),
            and(
              eq(atgAuctionLink.remoteStatus, "closed"),
              gte(atgAuctionLink.closedAt, closedSince),
            ),
          ),
        ),
      );
    return rows.map(({ link }) => toAuctionLink(link));
  }

  async hasCatalogueChangesSince(saleId: string, since: Date): Promise<boolean> {
    const [saleChanged] = await this.db
      .select({ id: sale.id })
      .from(sale)
      .where(and(eq(sale.id, saleId), gt(sale.updatedAt, since)))
      .limit(1);
    if (saleChanged) return true;
    const [artistChanged] = await this.db
      .select({ id: lot.id })
      .from(lot)
      .innerJoin(artistProfile, eq(artistProfile.id, lot.artistId))
      .where(
        and(
          or(
            eq(lot.saleId, saleId),
            inArray(
              lot.id,
              this.db
                .select({ id: atgLotLink.lotId })
                .from(atgLotLink)
                .where(eq(atgLotLink.saleId, saleId)),
            ),
          ),
          gt(artistProfile.updatedAt, since),
        ),
      )
      .limit(1);
    if (artistChanged) return true;
    const [lotChanged] = await this.db
      .select({ id: lot.id })
      .from(lot)
      .where(
        and(
          or(
            eq(lot.saleId, saleId),
            inArray(
              lot.id,
              this.db
                .select({ id: atgLotLink.lotId })
                .from(atgLotLink)
                .where(eq(atgLotLink.saleId, saleId)),
            ),
          ),
          or(gt(lot.updatedAt, since), gt(lot.deletedAt, since)),
        ),
      )
      .limit(1);
    return Boolean(lotChanged);
  }
}
