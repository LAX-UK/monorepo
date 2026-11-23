import type { Database } from "@auction/db";
import { shopArtwork, shopEdition, shopOrder, shopOrderLine } from "@auction/db/schema";
import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  NO_SALES,
  type PrintRunLaxFactsReader,
  type PrintRunListing,
  type PrintRunSales,
} from "./print-run-lax-facts.js";

const BUCKET: Record<string, "COL" | "ART" | "LAX"> = {
  original_buyer_entitlement: "COL",
  artist: "ART",
  lax: "LAX",
};

/**
 * Reads a print run's LAX Shop listing and its sales through the column grants the worker holds
 * for the catalogue dry run (`WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS`) and the order mirror.
 * Nothing is written. Proofs are left out: they are not part of the run.
 */
export function createDrizzlePrintRunLaxFactsReader(db: Database): PrintRunLaxFactsReader {
  const original = alias(shopArtwork, "original");
  const main = alias(shopArtwork, "main_run");

  const listingColumns = {
    artworkId: shopArtwork.id,
    title: shopArtwork.title,
    runKind: shopArtwork.runKind,
    runSize: shopArtwork.runSize,
    allocBuyer: shopArtwork.allocBuyer,
    allocArtist: shopArtwork.allocArtist,
    allocLax: shopArtwork.allocLax,
    printSize: shopArtwork.printSize,
    printPaper: shopArtwork.printPaper,
    printPricePence: shopArtwork.printPricePence,
    printPriceFloorPence: shopArtwork.printPriceFloorPence,
  };

  return {
    async listingFor(query) {
      // The original's own listing carries its Zoho Product id; its prints point at it.
      const isMainListing = and(
        isNull(shopArtwork.mainRunArtworkId),
        or(eq(shopArtwork.runRole, "main"), isNull(shopArtwork.runRole)),
      );
      if (query.role === "main") {
        const [row] = await db
          .select(listingColumns)
          .from(shopArtwork)
          .innerJoin(original, eq(original.id, shopArtwork.sourceOriginalArtworkId))
          .where(and(eq(original.zohoProductId, query.originalZohoId), isMainListing))
          .orderBy(asc(shopArtwork.id))
          .limit(1);
        return (row as PrintRunListing | undefined) ?? null;
      }
      if (query.printSize === null || query.printPaper === null) return null;
      const [row] = await db
        .select(listingColumns)
        .from(shopArtwork)
        .innerJoin(main, eq(main.id, shopArtwork.mainRunArtworkId))
        .innerJoin(original, eq(original.id, main.sourceOriginalArtworkId))
        .where(
          and(
            eq(original.zohoProductId, query.originalZohoId),
            eq(shopArtwork.runRole, "companion"),
            eq(shopArtwork.printSize, query.printSize),
            eq(shopArtwork.printPaper, query.printPaper),
          ),
        )
        .orderBy(asc(shopArtwork.id))
        .limit(1);
      return (row as PrintRunListing | undefined) ?? null;
    },

    async sales(listingArtworkId): Promise<PrintRunSales> {
      const rows = await db
        .select({
          allocation: shopEdition.allocation,
          prints: sql<number>`count(*)::int`,
          firstPaidAt: sql<Date | null>`min(${shopOrder.paidAt})`,
          highest: sql<number | null>`max(${shopOrderLine.editionNumber})`,
        })
        .from(shopOrderLine)
        .innerJoin(shopEdition, eq(shopEdition.id, shopOrderLine.editionId))
        .innerJoin(shopOrder, eq(shopOrder.id, shopOrderLine.orderId))
        .where(
          and(
            eq(shopEdition.artworkId, listingArtworkId),
            isNull(shopEdition.proofNumber),
            eq(shopOrderLine.kind, "goods"),
            isNull(shopOrderLine.releasedAt),
            isNotNull(shopOrder.paidAt),
          ),
        )
        .groupBy(shopEdition.allocation);
      if (rows.length === 0) return NO_SALES;
      const allocated = { COL: 0, ART: 0, LAX: 0 };
      let firstSaleAt: Date | null = null;
      let highestNumber = 0;
      for (const row of rows) {
        const bucket = BUCKET[row.allocation ?? ""];
        if (bucket) allocated[bucket] += row.prints;
        const paid = row.firstPaidAt === null ? null : new Date(row.firstPaidAt);
        if (paid && (!firstSaleAt || paid < firstSaleAt)) firstSaleAt = paid;
        highestNumber = Math.max(highestNumber, row.highest ?? 0);
      }
      return { firstSaleAt, highestNumber, allocated };
    },
  };
}
