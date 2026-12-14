import type { Database } from "@auction/db";
import {
  shopArtist,
  shopArtwork,
  shopArtworkImage,
  shopEdition,
  shopEditionStockBatch,
  shopOriginalSale,
} from "@auction/db/schema";
import {
  ShopDomainError,
  assertLinkableToMainRun,
  assertValidRunSpec,
  openRatioOf,
  planOpenEditionBatch,
  sameOpenRatio,
} from "@auction/shop-domain";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type {
  AddStockBatchCommand,
  EditionRunConfig,
  EditionRunRepository,
  EditionStockBatch,
  StoredEditionRun,
} from "../application/ports/edition-run.repository.js";
import { notFound } from "../errors/shop-api-error.js";
import { proofsKeptFromColumns, runFromColumns, runToColumns } from "./edition-run-columns.js";
import { ensureLaxShopParty } from "./ensure-lax-party.js";

type Executor = Pick<Database, "select" | "update" | "insert">;

async function loadArtwork(db: Executor, artworkId: string) {
  const [row] = await db.select().from(shopArtwork).where(eq(shopArtwork.id, artworkId)).limit(1);
  return row ?? null;
}

async function imageKeyOf(
  db: Executor,
  artwork: { id: string; primaryImageUrl: string | null },
): Promise<string | null> {
  const [first] = await db
    .select({ mediaKey: shopArtworkImage.mediaKey })
    .from(shopArtworkImage)
    .where(eq(shopArtworkImage.artworkId, artwork.id))
    .orderBy(asc(shopArtworkImage.position))
    .limit(1);
  return first?.mediaKey ?? artwork.primaryImageUrl;
}

async function readRun(db: Executor, artworkId: string): Promise<StoredEditionRun | null> {
  const row = await loadArtwork(db, artworkId);
  if (!row) return null;
  const main = row.mainRunArtworkId ? await loadArtwork(db, row.mainRunArtworkId) : null;
  return runFromColumns(row, main ? proofsKeptFromColumns(main) : null);
}

/**
 * The collector of a run: the buyer of its linked original once that sale is assigned (the step
 * that gives the buyer their prints). Null with no linked original or no assigned sale.
 */
export async function findRunCollector(
  db: Pick<Database, "select">,
  artworkId: string,
): Promise<{ partyId: string } | null> {
  const [row] = await db
    .select({ partyId: shopOriginalSale.buyerPartyId })
    .from(shopArtwork)
    .innerJoin(
      shopOriginalSale,
      and(
        eq(shopOriginalSale.artworkId, shopArtwork.sourceOriginalArtworkId),
        eq(shopOriginalSale.status, "assigned"),
      ),
    )
    .where(eq(shopArtwork.id, artworkId))
    .orderBy(desc(shopOriginalSale.updatedAt))
    .limit(1);
  return row ? { partyId: row.partyId } : null;
}

function toBatch(row: typeof shopEditionStockBatch.$inferSelect): EditionStockBatch {
  return {
    id: row.id,
    artworkId: row.artworkId,
    firstStockRef: row.firstStockRef,
    quantity: row.quantity,
    buyerCount: row.buyerCount,
    artistCount: row.artistCount,
    laxCount: row.laxCount,
    heldForBuyerCount: row.heldForBuyerCount,
    ratioPeriod: row.ratioPeriod,
    custodyStatus: row.custodyStatus === "stored" ? "stored" : "unprinted",
    storageLocation: row.storageLocation,
    addedBySubjectId: row.addedBySubjectId,
    createdAt: row.createdAt,
  };
}

export function createDrizzleEditionRunRepository(db: Database): EditionRunRepository {
  return {
    getRun: (artworkId) => readRun(db, artworkId),

    async saveRun(artworkId: string, config: EditionRunConfig): Promise<void> {
      await db.transaction(async (tx) => {
        const executor = tx as unknown as Executor;
        const artwork = await loadArtwork(executor, artworkId);
        if (!artwork) throw notFound("Artwork not found");
        const { spec } = config;
        if (spec.type === "proof" || spec.type === "companion") {
          const main = await loadArtwork(executor, spec.mainRunId);
          if (!main?.runRole) throw new ShopDomainError("The main run was not found");
          assertLinkableToMainRun(
            { artistId: artwork.artistId, imageKey: await imageKeyOf(executor, artwork) },
            {
              role: main.runRole,
              artistId: main.artistId,
              imageKey: await imageKeyOf(executor, main),
            },
          );
          if (spec.type === "proof") {
            // The main run's own count is the truth, whatever the caller read earlier.
            assertValidRunSpec({
              ...spec,
              proofsKeptOnMain: proofsKeptFromColumns(main)[spec.proofType],
            });
          }
        }
        const columns = runToColumns(config);
        if (
          columns.allocBuyer &&
          columns.runTemplate === "custom" &&
          !artwork.sourceOriginalArtworkId
        ) {
          throw new ShopDomainError(
            "Buyer prints need an original on lax art. Link the original or set buyers to 0",
          );
        }
        // A different ratio on an open run starts a new ratio period: new prints are then
        // apportioned against the batches added after the change only. Prints already made keep
        // their holder.
        const before = artwork.runKind === "open" ? runFromColumns(artwork, null) : null;
        const beforeRatio = before ? openRatioOf(before.spec) : null;
        const nextRatio = openRatioOf(spec);
        const newPeriod =
          beforeRatio !== null && nextRatio !== null && !sameOpenRatio(beforeRatio, nextRatio);
        await tx
          .update(shopArtwork)
          .set({
            ...columns,
            ...(newPeriod ? { openRatioPeriod: artwork.openRatioPeriod + 1 } : {}),
          })
          .where(eq(shopArtwork.id, artworkId));
      });
    },

    async openRatioPeriod(artworkId: string): Promise<number> {
      const [row] = await db
        .select({ period: shopArtwork.openRatioPeriod })
        .from(shopArtwork)
        .where(eq(shopArtwork.id, artworkId))
        .limit(1);
      return row?.period ?? 0;
    },

    async listStockBatches(artworkId: string): Promise<EditionStockBatch[]> {
      const rows = await db
        .select()
        .from(shopEditionStockBatch)
        .where(eq(shopEditionStockBatch.artworkId, artworkId))
        .orderBy(asc(shopEditionStockBatch.firstStockRef));
      return rows.map(toBatch);
    },

    findCollector: (artworkId) => findRunCollector(db, artworkId),

    async addStockBatch(command: AddStockBatchCommand): Promise<EditionStockBatch> {
      return db.transaction(async (tx) => {
        const [artwork] = await tx
          .select()
          .from(shopArtwork)
          .where(eq(shopArtwork.id, command.artworkId))
          .for("update")
          .limit(1);
        if (!artwork) throw notFound("Artwork not found");
        if (artwork.runKind !== "open") {
          throw new ShopDomainError("Prints can only be added to an open edition");
        }
        const [{ lastStockRef } = { lastStockRef: 0 }] = await tx
          .select({ lastStockRef: sql<number>`coalesce(max(${shopEdition.stockRef}), 0)::int` })
          .from(shopEdition)
          .where(eq(shopEdition.artworkId, artwork.id));
        const plan = planOpenEditionBatch({
          firstStockRef: lastStockRef + 1,
          buyerCount: command.buyerCount,
          artistCount: command.artistCount,
          laxCount: command.laxCount,
          heldForBuyerCount: command.heldForBuyerCount,
        });
        if (command.buyerCount > 0 && !command.buyerPartyId) {
          throw new ShopDomainError("The buyer of the original is not known yet");
        }
        const laxPartyId = await ensureLaxShopParty(tx as unknown as Database);
        const [artist] = await tx
          .select({ partyId: shopArtist.partyId })
          .from(shopArtist)
          .where(eq(shopArtist.id, artwork.artistId))
          .limit(1);
        if (command.artistCount > 0 && !artist?.partyId) {
          throw new ShopDomainError("The artist has no party to own prints yet");
        }
        const storageLocation = command.storageLocation?.trim() || null;
        const ownerOf = (allocation: (typeof plan)[number]["allocation"]) =>
          allocation === "lax"
            ? laxPartyId
            : allocation === "original_buyer_entitlement"
              ? command.buyerPartyId
              : (artist?.partyId ?? null);
        await tx.insert(shopEdition).values(
          plan.map((row) => ({
            artworkId: artwork.id,
            editionNumber: row.editionNumber,
            stockRef: row.stockRef,
            allocation: row.allocation,
            heldForBuyer: row.heldForBuyer === true,
            ownerPartyId: ownerOf(row.allocation),
            listingStatus: "not_authorised" as const,
            custodyStatus: command.custodyStatus,
            storageLocation: command.custodyStatus === "stored" ? storageLocation : null,
          })),
        );
        const [batch] = await tx
          .insert(shopEditionStockBatch)
          .values({
            artworkId: artwork.id,
            firstStockRef: lastStockRef + 1,
            quantity: plan.length,
            buyerCount: command.buyerCount,
            artistCount: command.artistCount,
            laxCount: command.laxCount,
            heldForBuyerCount: command.heldForBuyerCount,
            ratioPeriod: command.ratioPeriod,
            custodyStatus: command.custodyStatus,
            storageLocation: command.custodyStatus === "stored" ? storageLocation : null,
            addedBySubjectId: command.addedBySubjectId,
          })
          .returning();
        if (!batch) throw new Error("Failed to record the stock batch");
        return toBatch(batch);
      });
    },
  };
}
