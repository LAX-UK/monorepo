import type { Database } from "@auction/db";
import { shopArtwork } from "@auction/db/schema";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { EditionRunUnitOfWork } from "../../application/edition-runs/edition-run.ports.js";
import type {
  ZohoPrintCatalogueUnitOfWork,
  ZohoPrintListing,
  ZohoPrintListingStore,
} from "../../application/edition-runs/zoho-print-catalogue.service.js";
import type { ShopUnitOfWorkFactory } from "../../application/ports/shop-unit-of-work.js";
import { shopPhaseDbSession } from "../drizzle-shop-transaction-effects.js";

/** The prints listing columns the Zoho print catalogue apply reads and writes (0413). */
export function createDrizzleZohoPrintListingStore(db: Database): ZohoPrintListingStore {
  const original = alias(shopArtwork, "original");
  const main = alias(shopArtwork, "main_run");
  const mainOriginal = alias(shopArtwork, "main_original");
  return {
    async findOriginalListing(originalZohoId) {
      const [row] = await db
        .select({ artworkId: shopArtwork.id })
        .from(shopArtwork)
        .where(
          and(
            eq(shopArtwork.zohoProductId, originalZohoId),
            isNull(shopArtwork.runKind),
            isNull(shopArtwork.archivedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    },

    async lockListing(artworkId): Promise<ZohoPrintListing | null> {
      const [row] = await db
        .select({
          artworkId: shopArtwork.id,
          artistId: shopArtwork.artistId,
          importKey: shopArtwork.importKey,
          title: shopArtwork.title,
          printSize: shopArtwork.printSize,
          printPaper: shopArtwork.printPaper,
          printPricePence: shopArtwork.printPricePence,
          framesOffered: shopArtwork.framesOffered,
          mainRunArtworkId: shopArtwork.mainRunArtworkId,
          originalZohoId: original.zohoProductId,
          mainOriginalZohoId: mainOriginal.zohoProductId,
        })
        .from(shopArtwork)
        .leftJoin(original, eq(original.id, shopArtwork.sourceOriginalArtworkId))
        .leftJoin(main, eq(main.id, shopArtwork.mainRunArtworkId))
        .leftJoin(mainOriginal, eq(mainOriginal.id, main.sourceOriginalArtworkId))
        .where(and(eq(shopArtwork.id, artworkId), isNotNull(shopArtwork.runKind)))
        .limit(1)
        .for("update", { of: shopArtwork });
      if (!row) return null;
      const { mainOriginalZohoId, ...listing } = row;
      return { ...listing, originalZohoId: listing.originalZohoId ?? mainOriginalZohoId };
    },

    async writeColumns(artworkId, columns) {
      const set: Partial<typeof shopArtwork.$inferInsert> = {};
      if (columns.title !== undefined) set.title = columns.title;
      if (columns.printSize !== undefined) set.printSize = columns.printSize;
      if (columns.printPaper !== undefined) set.printPaper = columns.printPaper;
      if (columns.printPricePence !== undefined) set.printPricePence = columns.printPricePence;
      if (columns.framesOffered !== undefined) set.framesOffered = [...columns.framesOffered];
      if (Object.keys(set).length === 0) return;
      await db.update(shopArtwork).set(set).where(eq(shopArtwork.id, artworkId));
    },
  };
}

/** Both port sets on one shop transaction. */
export function createDrizzleZohoPrintCatalogueUnitOfWork(
  uow: ShopUnitOfWorkFactory,
  editionRuns: EditionRunUnitOfWork,
): ZohoPrintCatalogueUnitOfWork {
  return {
    run: (fn) =>
      uow.run((effects) =>
        fn({
          runs: editionRuns.bind(effects),
          listings: createDrizzleZohoPrintListingStore(shopPhaseDbSession(effects) as Database),
        }),
      ),
  };
}
