import {
  PRINT_FRAME_CODES,
  type PrintFrameCode,
  catalogueFrameSkuCode,
  listingFrameSkuCode,
  openRatioOfLegacySplit,
  printCodeForOriginal,
} from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import {
  shopArtwork,
  shopEdition,
  shopEditionFraming,
  shopFramingEditionOffer,
  shopFramingOption,
  shopOrder,
  shopOrderLine,
} from "@auction/db/schema";
import type { IArtworkRegisterReader } from "@auction/persistence/interfaces";
import { type SQL, and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { OrderFulfilmentFactsReader } from "../../fulfilment/order-facts.js";
import { paperCodeOf, printSkuOf, sizeCodeOf } from "../../fulfilment/plan-order.js";
import type { PrintRunLaxFactsReader } from "../print-run-lax-facts.js";
import type {
  CatalogueMigrationLaxReader,
  MigrationLaxRunFacts,
  MigrationSoldSku,
} from "./migration-ports.js";

type ListingRow = {
  id: string;
  title: string;
  medium: string | null;
  dimensions: string | null;
  year: number | null;
  runKind: "limited" | "open" | null;
  runRole: "main" | "proof" | "companion" | "set_apart" | null;
  runSize: number | null;
  allocBuyer: number | null;
  allocArtist: number | null;
  allocLax: number | null;
  openRatioBuyer: number | null;
  openRatioArtist: number | null;
  openRatioLax: number | null;
  openDefaultArtistPct: number | null;
  printSize: string | null;
  printPaper: string | null;
  printFrame: string | null;
  printPricePence: number | null;
  printPriceFloorPence: number | null;
  proofsKeptAp: number | null;
  proofsKeptPp: number | null;
  proofsKeptHc: number | null;
  proofsKeptBat: number | null;
  mainRunArtworkId: string | null;
  sourceOriginalArtworkId: string | null;
  zohoProductId: string | null;
  /** 0413: the frames Zoho offers, as LAX Shop applied them; null before the flip. */
  framesOffered: string[] | null;
};

/**
 * The frames a listing sells with, in Zoho's codes (design 1.3 `Frames_Offered`), by the same
 * rule as the SKUs the order mirror sells (`listingFrameSkuCode`, `catalogueFrameSkuCode`): the
 * listing's own frame code whatever its framing mode, and every catalogue frame offered on it. A
 * `framed_only` listing never offers a print unframed, so a blank frame adds nothing there.
 */
export function framesOfListing(input: {
  framingMode: string | null;
  printFrame: string | null;
  offeredFrames: readonly string[];
}): PrintFrameCode[] {
  const frames = new Set<PrintFrameCode>();
  const listed = listingFrameSkuCode({
    printFrame: input.printFrame,
    framedByArtist: input.framingMode === "framed_by_artist",
  });
  if (listed && !(listed === "UNF" && input.framingMode === "framed_only")) frames.add(listed);
  for (const frame of input.offeredFrames) {
    const code = catalogueFrameSkuCode(frame);
    if (code) frames.add(code);
  }
  return [...frames];
}

/**
 * Reads LAX Shop's print runs for the catalogue migration through the worker's column grants
 * (print group, catalogue, migration and fulfilment reads). Nothing is written.
 */
export function createDrizzleCatalogueMigrationLaxReader(deps: {
  db: Database;
  register: Pick<IArtworkRegisterReader, "findByZohoProductId" | "findByStockCode">;
  sales: PrintRunLaxFactsReader;
  orders: OrderFulfilmentFactsReader;
}): CatalogueMigrationLaxReader {
  const { db, register } = deps;

  async function readRuns(scope?: SQL): Promise<MigrationLaxRunFacts[]> {
    const listings = (await db
      .select(listingColumns)
      .from(shopArtwork)
      .where(and(isNotNull(shopArtwork.runKind), scope))
      .orderBy(asc(shopArtwork.id))) as ListingRow[];
    const byId = new Map(listings.map((row) => [row.id, row]));

    // Originals are listings too (lax.art); the runs point at them.
    const originalIds = [
      ...new Set(
        listings.flatMap((row) =>
          row.sourceOriginalArtworkId ? [row.sourceOriginalArtworkId] : [],
        ),
      ),
    ];
    const originals = new Map<string, string | null>();
    if (originalIds.length > 0) {
      const rows = await db
        .select({ id: shopArtwork.id, zohoProductId: shopArtwork.zohoProductId })
        .from(shopArtwork)
        .where(inArray(shopArtwork.id, originalIds));
      for (const row of rows) originals.set(row.id, row.zohoProductId);
    }

    const isMain = (row: ListingRow) =>
      row.mainRunArtworkId === null && (row.runRole === "main" || row.runRole === null);
    const runs = listings.filter(
      (row) =>
        (isMain(row) && row.sourceOriginalArtworkId !== null) ||
        (row.runRole === "companion" && row.mainRunArtworkId !== null),
    );
    const originalOf = (row: ListingRow): string | null =>
      isMain(row)
        ? row.sourceOriginalArtworkId
        : (byId.get(row.mainRunArtworkId ?? "")?.sourceOriginalArtworkId ??
          row.sourceOriginalArtworkId);
    const mainRunsOn = new Map<string, number>();
    for (const row of runs) {
      const original = originalOf(row);
      if (isMain(row) && original) mainRunsOn.set(original, (mainRunsOn.get(original) ?? 0) + 1);
    }

    const ids = runs.map((row) => row.id);
    const framing = new Map<string, string>();
    const offered = new Map<string, string[]>();
    if (ids.length > 0) {
      for (const row of await db
        .select({ artworkId: shopEditionFraming.artworkId, mode: shopEditionFraming.mode })
        .from(shopEditionFraming)
        .where(inArray(shopEditionFraming.artworkId, ids))) {
        framing.set(row.artworkId, row.mode);
      }
      for (const row of await db
        .select({ artworkId: shopFramingEditionOffer.artworkId, frame: shopFramingOption.frame })
        .from(shopFramingEditionOffer)
        .innerJoin(shopFramingOption, eq(shopFramingOption.id, shopFramingEditionOffer.optionId))
        .where(
          and(
            inArray(shopFramingEditionOffer.artworkId, ids),
            eq(shopFramingOption.status, "active"),
          ),
        )) {
        offered.set(row.artworkId, [...(offered.get(row.artworkId) ?? []), row.frame]);
      }
    }

    const result: MigrationLaxRunFacts[] = [];
    for (const row of runs) {
      const role = isMain(row) ? "main" : "companion";
      const originalListing = originalOf(row);
      const originalZohoId = originalListing ? (originals.get(originalListing) ?? null) : null;
      const originalEntry = originalZohoId
        ? await register.findByZohoProductId(originalZohoId)
        : null;
      const original = originalEntry?.kind === "original" ? originalEntry : null;
      let registerZohoId: string | null = null;
      if (role === "main" && original) {
        try {
          const printRow = await register.findByStockCode(printCodeForOriginal(original.stockCode));
          registerZohoId = printRow?.zohoProductId ?? null;
        } catch {
          // An unusable stock code is reported by the classifier as blocked.
        }
      }
      const sales = await deps.sales.sales(row.id);
      const actuals = await deps.orders.runSales(row.id);
      result.push({
        artworkId: row.id,
        title: row.title,
        role,
        mainArtworkId: role === "companion" ? row.mainRunArtworkId : null,
        original: {
          zohoProductId: originalZohoId,
          stockCode: original?.stockCode ?? null,
        },
        originalRegisterId: original?.id ?? null,
        registerZohoId,
        mainRunsOnOriginal: originalListing ? (mainRunsOn.get(originalListing) ?? 0) : 0,
        size: sizeCodeOf(row.printSize),
        paper: paperCodeOf(row.printPaper),
        // Once Zoho is the catalogue master, the frames it offers (as LAX applied them).
        frames:
          row.framesOffered !== null
            ? (PRINT_FRAME_CODES.filter((code) =>
                row.framesOffered?.includes(code),
              ) as PrintFrameCode[])
            : framesOfListing({
                framingMode: framing.get(row.id) ?? null,
                printFrame: row.printFrame,
                offeredFrames: offered.get(row.id) ?? [],
              }),
        basePricePence: row.printPricePence,
        priceFloorPence: row.printPriceFloorPence,
        proofs: {
          AP: row.proofsKeptAp,
          PP: row.proofsKeptPp,
          HC: row.proofsKeptHc,
          BAT: row.proofsKeptBat,
        },
        edition: editionOf(row),
        limits: {
          firstSaleAt: sales.firstSaleAt,
          highestNumber: sales.highestNumber,
          allocated: sales.allocated,
        },
        actuals: {
          collector: actuals.collector,
          artist: actuals.artist,
          lax: actuals.lax,
          heldForCollector: actuals.heldForCollector ?? 0,
        },
        medium: row.medium,
        dimensions: row.dimensions,
        year: row.year,
      });
    }
    return result;
  }

  const listingColumns = {
    id: shopArtwork.id,
    title: shopArtwork.title,
    medium: shopArtwork.medium,
    dimensions: shopArtwork.dimensions,
    year: shopArtwork.yearCreated,
    runKind: shopArtwork.runKind,
    runRole: shopArtwork.runRole,
    runSize: shopArtwork.runSize,
    allocBuyer: shopArtwork.allocBuyer,
    allocArtist: shopArtwork.allocArtist,
    allocLax: shopArtwork.allocLax,
    openRatioBuyer: shopArtwork.openRatioBuyer,
    openRatioArtist: shopArtwork.openRatioArtist,
    openRatioLax: shopArtwork.openRatioLax,
    openDefaultArtistPct: shopArtwork.openDefaultArtistPct,
    printSize: shopArtwork.printSize,
    printPaper: shopArtwork.printPaper,
    printFrame: shopArtwork.printFrame,
    printPricePence: shopArtwork.printPricePence,
    printPriceFloorPence: shopArtwork.printPriceFloorPence,
    proofsKeptAp: shopArtwork.proofsKeptAp,
    proofsKeptPp: shopArtwork.proofsKeptPp,
    proofsKeptHc: shopArtwork.proofsKeptHc,
    proofsKeptBat: shopArtwork.proofsKeptBat,
    mainRunArtworkId: shopArtwork.mainRunArtworkId,
    sourceOriginalArtworkId: shopArtwork.sourceOriginalArtworkId,
    zohoProductId: shopArtwork.zohoProductId,
    framesOffered: shopArtwork.framesOffered,
  };

  return {
    runs() {
      return readRuns();
    },

    async run(artworkId) {
      const [self] = await db
        .select({
          id: shopArtwork.id,
          mainRunArtworkId: shopArtwork.mainRunArtworkId,
          sourceOriginalArtworkId: shopArtwork.sourceOriginalArtworkId,
        })
        .from(shopArtwork)
        .where(and(eq(shopArtwork.id, artworkId), isNotNull(shopArtwork.runKind)))
        .limit(1);
      if (!self) return null;
      let originalListing = self.sourceOriginalArtworkId;
      if (self.mainRunArtworkId) {
        const [main] = await db
          .select({ sourceOriginalArtworkId: shopArtwork.sourceOriginalArtworkId })
          .from(shopArtwork)
          .where(eq(shopArtwork.id, self.mainRunArtworkId))
          .limit(1);
        originalListing = main?.sourceOriginalArtworkId ?? originalListing;
      }
      // The run, its main run and every main run of the same original (for the several-main check).
      const scope = or(
        eq(shopArtwork.id, artworkId),
        self.mainRunArtworkId ? eq(shopArtwork.id, self.mainRunArtworkId) : undefined,
        originalListing ? eq(shopArtwork.sourceOriginalArtworkId, originalListing) : undefined,
      );
      const runs = await readRuns(scope);
      return runs.find((run) => run.artworkId === artworkId) ?? null;
    },

    async soldSkus(artworkId, printGroupId) {
      const orderRows = await db
        .selectDistinct({ orderId: shopOrderLine.orderId })
        .from(shopOrderLine)
        .innerJoin(shopEdition, eq(shopEdition.id, shopOrderLine.editionId))
        .innerJoin(shopOrder, eq(shopOrder.id, shopOrderLine.orderId))
        .where(
          and(
            eq(shopEdition.artworkId, artworkId),
            isNull(shopEdition.proofNumber),
            eq(shopOrderLine.kind, "goods"),
            isNull(shopOrderLine.releasedAt),
            isNotNull(shopOrder.paidAt),
          ),
        )
        .orderBy(asc(shopOrderLine.orderId));
      const skus: MigrationSoldSku[] = [];
      for (const { orderId } of orderRows) {
        const facts = await deps.orders.read(orderId);
        for (const line of facts?.prints ?? []) {
          if (line.printsArtworkId !== artworkId || line.released) continue;
          const sku = printSkuOf(line, printGroupId);
          skus.push(sku.ok ? { sku: sku.value.sku } : { sku: null, reason: sku.reason });
        }
      }
      return skus;
    },
  };
}

/** The run's plan as LAX holds it: a numbered plan in counts, or an open ratio in parts. */
function editionOf(row: ListingRow): MigrationLaxRunFacts["edition"] {
  if (row.runKind === "limited") {
    if (
      row.runSize === null ||
      row.allocBuyer === null ||
      row.allocArtist === null ||
      row.allocLax === null
    ) {
      return null;
    }
    return {
      type: "numbered",
      plan: {
        totalEditionQuantity: row.runSize,
        collectorAllocation: row.allocBuyer,
        artistAllocation: row.allocArtist,
        laxAllocation: row.allocLax,
      },
    };
  }
  if (row.runKind === "open") {
    if (row.openRatioBuyer !== null && row.openRatioArtist !== null && row.openRatioLax !== null) {
      return {
        type: "open",
        ratio: {
          collector: row.openRatioBuyer,
          artist: row.openRatioArtist,
          lax: row.openRatioLax,
        },
      };
    }
    // An open run saved before the collector share: artist and LAX percent, no collector (4.2).
    if (row.openDefaultArtistPct !== null) {
      return { type: "open", ratio: openRatioOfLegacySplit(row.openDefaultArtistPct) };
    }
  }
  return null;
}
