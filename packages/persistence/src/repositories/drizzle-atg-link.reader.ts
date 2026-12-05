import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import { atgAuctionLink, atgLotLink, lot, sale } from "@auction/db/schema";
import {
  type AtgAuctionType,
  type AtgDistribution,
  type AtgLotChannelState,
  type AtgLotPublicResult,
  type AtgLotSellingSummary,
  type AtgRemoteStatus,
  type AtgSaleOwnershipSnapshot,
  type AtgSaleResultRow,
  type AtgSaleSellingSummary,
  type AtgSaleSyncView,
  DEFAULT_ATG_SALE_SETTINGS,
  type ResolveSaleSellingPlatformInput,
  type SaleStatus,
  atgLotOutcome,
  resolveSaleSellingPlatform,
  toAtgSaleSellingSummary,
} from "@auction/types";
import { and, asc, count, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import type { IAtgLinkReader } from "../interfaces/index.js";
import { atgLotEndedSql, atgLotSoldSql } from "./atg-lot-link.sql.js";

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

type OwnershipRow = ResolveSaleSellingPlatformInput & {
  atgApprovedAt: string | null;
  atgDistribution: AtgDistribution;
  atgLotCount: number;
  atgEndedLotCount: number;
  atgWhiteLabelUrl: string | null;
  atgSaleroomUrl: string | null;
  atgHasSyncError: boolean;
  atgAuctionType: AtgAuctionType;
  atgPublishedAt: string | null;
  atgClosedAt: string | null;
  atgLastPolledAt: string | null;
  atgRemoteCheckedAt: string | null;
  atgRemotePublished: boolean | null;
  atgRemoteMissingAt: string | null;
  atgRemoteStartsAt: string | null;
  atgRemoteEndsAt: string | null;
  saleStartTime: string;
  saleEndTime: string | null;
};

export class DrizzleAtgLinkReader implements IAtgLinkReader {
  constructor(private readonly db: Database) {}

  async getSaleView(saleId: string): Promise<AtgSaleSyncView | null> {
    const [row] = await this.db
      .select({ saleId: sale.id, saleStatus: sale.status, link: atgAuctionLink })
      .from(sale)
      .leftJoin(atgAuctionLink, eq(atgAuctionLink.saleId, sale.id))
      .where(and(eq(sale.id, saleId), saleNotDeleted()))
      .limit(1);
    if (!row) return null;

    const lotRows = await this.db
      .select({
        lotId: lot.id,
        lotNumber: lot.lotNumber,
        title: lot.title,
        link: atgLotLink,
      })
      .from(lot)
      .leftJoin(atgLotLink, eq(atgLotLink.lotId, lot.id))
      .where(and(eq(lot.saleId, saleId), lotNotDeleted(), ne(lot.status, "cancelled")))
      .orderBy(sql`${lot.lotNumber} asc nulls last`, asc(lot.createdAt));

    const link = row.link;
    const saleStatus = row.saleStatus as SaleStatus;
    const sellingPlatform = resolveSaleSellingPlatform({
      saleStatus,
      atgRemoteStatus: (link?.remoteStatus as AtgRemoteStatus | undefined) ?? null,
      atgLinked: Boolean(link?.atgAuctionId),
      atgSoldLotCount: lotRows.filter(
        (r) =>
          r.link && atgLotOutcome({ remoteStatus: r.link.status, sold: r.link.sold }) === "sold",
      ).length,
    });
    return {
      saleId: row.saleId,
      saleStatus,
      sellingPlatform,
      saleCancelled: saleStatus === "cancelled",
      linked: Boolean(link?.atgAuctionId),
      atgAuctionId: link?.atgAuctionId ?? null,
      remoteStatus: (link?.remoteStatus as AtgRemoteStatus | undefined) ?? null,
      approvedAt: iso(link?.atgApprovedAt ?? null),
      publishedAt: iso(link?.publishedAt ?? null),
      closedAt: iso(link?.closedAt ?? null),
      lastSyncedAt: iso(link?.lastSyncedAt ?? null),
      lastPolledAt: iso(link?.lastPolledAt ?? null),
      lastError: link?.lastError ?? null,
      settings: {
        auctionType:
          (link?.auctionType as AtgAuctionType | undefined) ??
          DEFAULT_ATG_SALE_SETTINGS.auctionType,
        distribution:
          (link?.distribution as AtgDistribution | undefined) ??
          DEFAULT_ATG_SALE_SETTINGS.distribution,
      },
      settingsUpdatedAt: iso(link?.settingsUpdatedAt ?? null),
      whiteLabelUrl: link?.whiteLabelUrl ?? null,
      saleroomUrl: link?.saleroomUrl ?? null,
      results: (link?.resultsSnapshot as AtgSaleResultRow[] | null | undefined) ?? [],
      lots: lotRows.map((r) => ({
        lotId: r.lotId,
        lotNumber: r.lotNumber,
        title: r.title,
        atgLotId: r.link?.atgLotId ?? null,
        imageCount: r.link?.imageNames.length ?? 0,
        lastSyncedAt: iso(r.link?.lastSyncedAt ?? null),
        lastError: r.link?.lastError ?? null,
        remoteStatus: r.link?.status ?? null,
        sold: r.link?.sold ?? null,
        hammerPrice: r.link?.hammerPrice ?? null,
        currentMaxBid: r.link?.currentMaxBid ?? null,
        numberOfBids: r.link?.numberOfBids ?? null,
        lastPolledAt: iso(r.link?.lastPolledAt ?? null),
      })),
    };
  }

  async getSaleOwnership(saleId: string): Promise<AtgSaleOwnershipSnapshot | null> {
    return (await this.getSaleOwnerships([saleId])).get(saleId) ?? null;
  }

  async getSaleOwnerships(saleIds: string[]): Promise<Map<string, AtgSaleOwnershipSnapshot>> {
    const out = new Map<string, AtgSaleOwnershipSnapshot>();
    for (const [saleId, row] of await this.ownershipRows(saleIds)) {
      out.set(saleId, {
        saleStatus: row.saleStatus,
        atgRemoteStatus: row.atgRemoteStatus,
        atgLinked: row.atgLinked,
        atgSoldLotCount: row.atgSoldLotCount,
        sellingPlatform: resolveSaleSellingPlatform(row),
        atgDistribution: row.atgDistribution,
        atgLotCount: row.atgLotCount,
        atgEndedLotCount: row.atgEndedLotCount,
        atgWhiteLabelUrl: row.atgWhiteLabelUrl,
        atgSaleroomUrl: row.atgSaleroomUrl,
        atgHasSyncError: row.atgHasSyncError,
        atgApprovedAt: row.atgApprovedAt,
        atgAuctionType: row.atgAuctionType,
        atgPublishedAt: row.atgPublishedAt,
        atgClosedAt: row.atgClosedAt,
        atgLastPolledAt: row.atgLastPolledAt,
        atgRemoteCheckedAt: row.atgRemoteCheckedAt,
        atgRemotePublished: row.atgRemotePublished,
        atgRemoteMissingAt: row.atgRemoteMissingAt,
        atgRemoteStartsAt: row.atgRemoteStartsAt,
        atgRemoteEndsAt: row.atgRemoteEndsAt,
        saleStartTime: row.saleStartTime,
        saleEndTime: row.saleEndTime,
      });
    }
    return out;
  }

  async getPolledSaleOwnerships(closedSince: Date): Promise<Map<string, AtgSaleOwnershipSnapshot>> {
    const rows = await this.db
      .select({ saleId: atgAuctionLink.saleId })
      .from(atgAuctionLink)
      .innerJoin(sale, eq(sale.id, atgAuctionLink.saleId))
      .where(
        and(
          saleNotDeleted(),
          or(
            eq(atgAuctionLink.remoteStatus, "published"),
            and(
              eq(atgAuctionLink.remoteStatus, "closed"),
              gte(atgAuctionLink.closedAt, closedSince),
            ),
          ),
        ),
      );
    return this.getSaleOwnerships(rows.map((row) => row.saleId));
  }

  async getSaleSellingSummaries(saleIds: string[]): Promise<Map<string, AtgSaleSellingSummary>> {
    const out = new Map<string, AtgSaleSellingSummary>();
    for (const [saleId, row] of await this.ownershipRows(saleIds)) {
      out.set(saleId, toAtgSaleSellingSummary(row));
    }
    return out;
  }

  async getLotSellingSummaries(lotIds: string[]): Promise<Map<string, AtgLotSellingSummary>> {
    const out = new Map<string, AtgLotSellingSummary>();
    if (lotIds.length === 0) return out;
    const rows = await this.db
      .select({
        lotId: lot.id,
        saleId: lot.saleId,
        atgLotId: atgLotLink.atgLotId,
        remoteStatus: atgLotLink.status,
        lastError: atgLotLink.lastError,
        sold: atgLotLink.sold,
        numberOfBids: atgLotLink.numberOfBids,
      })
      .from(lot)
      .leftJoin(atgLotLink, eq(atgLotLink.lotId, lot.id))
      .where(and(inArray(lot.id, lotIds), lotNotDeleted()));
    const saleIds = [...new Set(rows.flatMap((r) => (r.saleId ? [r.saleId] : [])))];
    const sales = await this.getSaleSellingSummaries(saleIds);
    for (const row of rows) {
      out.set(row.lotId, {
        saleId: row.saleId,
        sale: row.saleId ? (sales.get(row.saleId) ?? null) : null,
        lot: row.atgLotId
          ? {
              remoteStatus: row.remoteStatus,
              lastError: row.lastError,
              sold: row.sold,
              numberOfBids: row.numberOfBids,
            }
          : null,
      });
    }
    return out;
  }

  /** One query for the link rows plus one grouped count of the lots, for any number of sales. */
  private async ownershipRows(saleIds: string[]): Promise<Map<string, OwnershipRow>> {
    const out = new Map<string, OwnershipRow>();
    if (saleIds.length === 0) return out;
    const rows = await this.db
      .select({
        saleId: sale.id,
        saleStatus: sale.status,
        saleStartTime: sale.startTime,
        saleEndTime: sale.endTime,
        remoteStatus: atgAuctionLink.remoteStatus,
        atgAuctionId: atgAuctionLink.atgAuctionId,
        approvedAt: atgAuctionLink.atgApprovedAt,
        distribution: atgAuctionLink.distribution,
        whiteLabelUrl: atgAuctionLink.whiteLabelUrl,
        saleroomUrl: atgAuctionLink.saleroomUrl,
        lastError: atgAuctionLink.lastError,
        auctionType: atgAuctionLink.auctionType,
        publishedAt: atgAuctionLink.publishedAt,
        closedAt: atgAuctionLink.closedAt,
        lastPolledAt: atgAuctionLink.lastPolledAt,
        remoteCheckedAt: atgAuctionLink.remoteCheckedAt,
        remotePublished: atgAuctionLink.remotePublished,
        remoteMissingAt: atgAuctionLink.remoteMissingAt,
        remoteStartsAt: atgAuctionLink.remoteStartsAt,
        remoteEndsAt: atgAuctionLink.remoteEndsAt,
      })
      .from(sale)
      .leftJoin(atgAuctionLink, eq(atgAuctionLink.saleId, sale.id))
      .where(and(inArray(sale.id, saleIds), saleNotDeleted()));
    const linkedIds = rows.filter((r) => r.atgAuctionId).map((r) => r.saleId);
    const lotRows =
      linkedIds.length === 0
        ? []
        : await this.db
            .select({
              saleId: atgLotLink.saleId,
              total: count(),
              sold: sql<number>`count(*) filter (where ${atgLotSoldSql(atgLotLink.sold, atgLotLink.status)})`,
              ended: sql<number>`count(*) filter (where ${atgLotEndedSql(atgLotLink.sold, atgLotLink.status)})`,
            })
            .from(atgLotLink)
            .where(inArray(atgLotLink.saleId, linkedIds))
            .groupBy(atgLotLink.saleId);
    const counts = new Map(lotRows.map((r) => [r.saleId, r]));
    for (const row of rows) {
      const lots = counts.get(row.saleId);
      out.set(row.saleId, {
        saleStatus: row.saleStatus as SaleStatus,
        atgRemoteStatus: (row.remoteStatus as AtgRemoteStatus | undefined) ?? null,
        atgLinked: Boolean(row.atgAuctionId),
        atgSoldLotCount: Number(lots?.sold ?? 0),
        atgLotCount: Number(lots?.total ?? 0),
        atgEndedLotCount: Number(lots?.ended ?? 0),
        atgApprovedAt: iso(row.approvedAt ?? null),
        atgWhiteLabelUrl: row.whiteLabelUrl ?? null,
        atgDistribution:
          (row.distribution as AtgDistribution | null) ?? DEFAULT_ATG_SALE_SETTINGS.distribution,
        atgSaleroomUrl: row.saleroomUrl ?? null,
        atgHasSyncError: Boolean(row.lastError),
        atgAuctionType:
          (row.auctionType as AtgAuctionType | null) ?? DEFAULT_ATG_SALE_SETTINGS.auctionType,
        atgPublishedAt: iso(row.publishedAt ?? null),
        atgClosedAt: iso(row.closedAt ?? null),
        atgLastPolledAt: iso(row.lastPolledAt ?? null),
        atgRemoteCheckedAt: iso(row.remoteCheckedAt ?? null),
        atgRemotePublished: row.remotePublished ?? null,
        atgRemoteMissingAt: iso(row.remoteMissingAt ?? null),
        atgRemoteStartsAt: iso(row.remoteStartsAt ?? null),
        atgRemoteEndsAt: iso(row.remoteEndsAt ?? null),
        saleStartTime: row.saleStartTime.toISOString(),
        saleEndTime: iso(row.saleEndTime ?? null),
      });
    }
    return out;
  }

  async getLotAtgState(lotId: string): Promise<AtgLotChannelState> {
    const [row] = await this.db
      .select({
        atgLotId: atgLotLink.atgLotId,
        numberOfBids: atgLotLink.numberOfBids,
        sold: atgLotLink.sold,
      })
      .from(atgLotLink)
      .where(eq(atgLotLink.lotId, lotId))
      .limit(1);
    if (!row?.atgLotId) {
      return { linked: false, numberOfBids: 0, sold: false };
    }
    return {
      linked: true,
      numberOfBids: row.numberOfBids ?? 0,
      sold: row.sold ?? false,
    };
  }

  async getLotResults(saleIds: string[]): Promise<Map<string, AtgLotPublicResult>> {
    const out = new Map<string, AtgLotPublicResult>();
    if (saleIds.length === 0) return out;
    const rows = await this.db
      .select({
        lotId: atgLotLink.lotId,
        remoteStatus: atgLotLink.status,
        sold: atgLotLink.sold,
        hammerPrice: atgLotLink.hammerPrice,
        numberOfBids: atgLotLink.numberOfBids,
      })
      .from(atgLotLink)
      // A lot moved to another sale is no longer one of this sale's lots on ATG.
      .innerJoin(lot, and(eq(lot.id, atgLotLink.lotId), eq(lot.saleId, atgLotLink.saleId)))
      .where(inArray(atgLotLink.saleId, saleIds));
    for (const row of rows) {
      const outcome = atgLotOutcome(row);
      out.set(row.lotId, {
        outcome,
        hammerPrice: outcome === "sold" ? row.hammerPrice : null,
        numberOfBids: row.numberOfBids ?? 0,
      });
    }
    return out;
  }

  async findAtgLotId(lotId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ atgLotId: atgLotLink.atgLotId })
      .from(atgLotLink)
      .where(eq(atgLotLink.lotId, lotId))
      .limit(1);
    return row?.atgLotId ?? null;
  }
}
