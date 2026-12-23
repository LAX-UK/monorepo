import type { Database } from "@auction/db";
import { shopArtwork, shopEdition } from "@auction/db/schema";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { PrintGroupFacts, PrintGroupFactsReader } from "./print-group-facts.js";

const EDITION_TYPE: Record<string, PrintGroupFacts["editionType"]> = {
  limited: "Numbered",
  open: "Open",
};

/**
 * Reads a prints listing from Shop's tables through the column grants the worker holds for this
 * and nothing else: the listing, its original, an open run's ratio, and a count of its prints by
 * who owns them (with those held for the collector and not yet sold).
 */
export function createDrizzlePrintGroupFactsReader(db: Database): PrintGroupFactsReader {
  const original = alias(shopArtwork, "original");

  return {
    async read(printsArtworkId) {
      const [row] = await db
        .select({
          title: shopArtwork.title,
          medium: shopArtwork.medium,
          dimensions: shopArtwork.dimensions,
          year: shopArtwork.yearCreated,
          runKind: shopArtwork.runKind,
          runRole: shopArtwork.runRole,
          mainRunArtworkId: shopArtwork.mainRunArtworkId,
          openRatioBuyer: shopArtwork.openRatioBuyer,
          openRatioArtist: shopArtwork.openRatioArtist,
          openRatioLax: shopArtwork.openRatioLax,
          openDefaultArtistPct: shopArtwork.openDefaultArtistPct,
          originalId: shopArtwork.sourceOriginalArtworkId,
          originalZohoProductId: original.zohoProductId,
        })
        .from(shopArtwork)
        .leftJoin(original, eq(original.id, shopArtwork.sourceOriginalArtworkId))
        .where(eq(shopArtwork.id, printsArtworkId))
        .limit(1);
      if (!row) return null;

      const [others] = row.originalId
        ? await db
            .select({ listings: sql<number>`count(*)::int` })
            .from(shopArtwork)
            .where(
              and(
                eq(shopArtwork.sourceOriginalArtworkId, row.originalId),
                ne(shopArtwork.id, printsArtworkId),
                eq(shopArtwork.runRole, "main"),
              ),
            )
        : [];

      // Proofs are listed on their own and are not part of the numbered run.
      const counts = await db
        .select({
          allocation: shopEdition.allocation,
          prints: sql<number>`count(*)::int`,
          heldUnsold: sql<number>`(count(*) filter (where ${shopEdition.heldForBuyer} and ${shopEdition.listingStatus} <> 'sold'))::int`,
        })
        .from(shopEdition)
        .where(and(eq(shopEdition.artworkId, printsArtworkId), isNull(shopEdition.proofNumber)))
        .groupBy(shopEdition.allocation);
      const held = (allocation: string) =>
        counts.find((entry) => entry.allocation === allocation)?.prints ?? 0;
      const collector = held("original_buyer_entitlement");
      const artist = held("artist");
      const lax = held("lax");
      const heldForCollector = counts.reduce((sum, entry) => sum + Number(entry.heldUnsold), 0);
      const isOpen = row.runKind === "open";
      const openRatio = !isOpen
        ? null
        : row.openRatioBuyer !== null && row.openRatioArtist !== null && row.openRatioLax !== null
          ? { collector: row.openRatioBuyer, artist: row.openRatioArtist, lax: row.openRatioLax }
          : row.openDefaultArtistPct !== null
            ? // Saved by the release before the ratio: its percent, nothing for the collector.
              {
                collector: 0,
                artist: row.openDefaultArtistPct,
                lax: 100 - row.openDefaultArtistPct,
              }
            : null;

      return {
        printsArtworkId,
        isMainRun:
          row.mainRunArtworkId === null && row.runRole !== "proof" && row.runRole !== "companion",
        title: row.title,
        medium: row.medium,
        dimensions: row.dimensions,
        year: row.year,
        otherMainRunsOnOriginal: others?.listings ?? 0,
        original: row.originalId
          ? { artworkId: row.originalId, zohoProductId: row.originalZohoProductId ?? null }
          : null,
        editionType: row.runKind ? (EDITION_TYPE[row.runKind] ?? null) : null,
        total: collector + artist + lax,
        collector,
        artist,
        lax,
        openRatio,
        heldForCollector: isOpen ? heldForCollector : 0,
      };
    },
  };
}
