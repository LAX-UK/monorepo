import type { Database } from "@auction/db";
import {
  shopArtist,
  shopArtwork,
  shopArtworkImage,
  shopEdition,
  shopMediaAsset,
  shopParty,
} from "@auction/db/schema";
import { asc, count, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { editionCardLines } from "../application/edition-runs/edition-card-lines.js";
import type {
  ArtworkImageReadModel,
  ArtworkSummaryReadModel,
} from "../application/read-models/catalogue.read-model.js";
import { createDrizzleEditionCardFactsReader } from "./edition-runs/drizzle-edition-card-facts.reader.js";
import {
  type ArtworkCatalogueRow,
  parseDbNumeric,
  toPublicArtworkSummary,
} from "./map-public-artwork.js";
import { sellableEditionCountSql } from "./shop-edition-availability.js";

type EditionCounts = { total: number; available: number };

/** Turns a stored image value (media key, root-relative seed path or absolute URL) into a public URL. */
export type ResolveArtworkMediaUrl = (value: string | null | undefined) => string | null;

/** Columns every public artwork read selects; callers join `shopArtist` and `shopParty`. */
export const publicArtworkColumns = {
  artworkId: shopArtwork.id,
  slug: shopArtwork.slug,
  title: shopArtwork.title,
  description: shopArtwork.description,
  primaryImageUrl: shopArtwork.primaryImageUrl,
  saleState: shopArtwork.saleState,
  dimensions: shopArtwork.dimensions,
  heightCm: shopArtwork.heightCm,
  widthCm: shopArtwork.widthCm,
  depthCm: shopArtwork.depthCm,
  medium: shopArtwork.medium,
  yearCreated: shopArtwork.yearCreated,
  objectType: shopArtwork.objectType,
  rarity: shopArtwork.rarity,
  hasCertificate: shopArtwork.hasCertificate,
  provenance: shopArtwork.provenance,
  exhibitionHistory: shopArtwork.exhibitionHistory,
  seoTitle: shopArtwork.seoTitle,
  seoDescription: shopArtwork.seoDescription,
  updatedAt: shopArtwork.updatedAt,
  salesChannel: shopArtwork.salesChannel,
  artistName: shopParty.displayName,
  artistSlug: shopArtist.slug,
  eligibleForEditionAllocation: shopArtwork.eligibleForEditionAllocation,
  printPricePence: shopArtwork.printPricePence,
  createdAt: shopArtwork.createdAt,
};

export type SelectedArtworkRow = {
  artworkId: string;
  slug: string;
  title: string;
  description: string | null;
  primaryImageUrl: string | null;
  saleState: "for_sale" | "price_on_application" | "sold";
  dimensions: string | null;
  heightCm: string | null;
  widthCm: string | null;
  depthCm: string | null;
  medium: string | null;
  yearCreated: number | null;
  objectType: ArtworkCatalogueRow["objectType"];
  rarity: ArtworkCatalogueRow["rarity"];
  hasCertificate: boolean;
  provenance: string | null;
  exhibitionHistory: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: Date;
  salesChannel: "shop" | "art";
  artistName: string;
  artistSlug: string;
  eligibleForEditionAllocation: boolean;
  printPricePence: number | null;
  createdAt: Date;
  placementPosition?: number;
};

export async function editionCountsByArtworkId(
  db: Database,
  artworkIds: string[],
): Promise<Map<string, EditionCounts>> {
  if (artworkIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({
      artworkId: shopEdition.artworkId,
      total: count(),
      available: sellableEditionCountSql,
    })
    .from(shopEdition)
    .where(inArray(shopEdition.artworkId, artworkIds))
    .groupBy(shopEdition.artworkId);
  return new Map(
    rows.map((row) => [
      row.artworkId,
      { total: Number(row.total), available: Number(row.available) },
    ]),
  );
}

export function toArtworkCatalogueRow(
  row: SelectedArtworkRow,
  editionCounts: Map<string, EditionCounts>,
  resolveMediaUrl: ResolveArtworkMediaUrl,
  images: ArtworkImageReadModel[] = [],
  primaryImageAsset: ArtworkCatalogueRow["primaryImageAsset"] = null,
): ArtworkCatalogueRow {
  const counts = editionCounts.get(row.artworkId) ?? { total: 0, available: 0 };
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    primaryImageUrl: resolveMediaUrl(row.primaryImageUrl),
    primaryImageAsset,
    images,
    artistName: row.artistName,
    artistSlug: row.artistSlug,
    saleState: row.saleState,
    dimensions: row.dimensions,
    heightCm: parseDbNumeric(row.heightCm),
    widthCm: parseDbNumeric(row.widthCm),
    depthCm: parseDbNumeric(row.depthCm),
    medium: row.medium,
    yearCreated: row.yearCreated,
    objectType: row.objectType,
    rarity: row.rarity,
    hasCertificate: row.hasCertificate,
    provenance: row.provenance,
    exhibitionHistory: row.exhibitionHistory,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    updatedAt: row.updatedAt,
    listedAt: row.createdAt,
    salesChannel: row.salesChannel,
    eligibleForEditionAllocation: row.eligibleForEditionAllocation,
    printPricePence: row.printPricePence,
    totalEditionCount: counts.total,
    availableEditionCount: counts.available,
  };
}

type StoredCoverImage = {
  artworkId: string;
  mediaKey: string;
  blurDataUrl?: string | null;
  dominantHex?: string | null;
};

/**
 * The first gallery image of each artwork, in position order, as a public URL. `rows` must already
 * be ordered by position; an image that does not resolve to a URL is skipped.
 */
export function firstImageByArtworkId(
  rows: readonly StoredCoverImage[],
  resolveMediaUrl: ResolveArtworkMediaUrl,
): Map<string, ArtworkImageReadModel> {
  const covers = new Map<string, ArtworkImageReadModel>();
  for (const row of rows) {
    if (covers.has(row.artworkId)) continue;
    const url = resolveMediaUrl(row.mediaKey);
    if (url)
      covers.set(row.artworkId, {
        url,
        alt: null,
        caption: null,
        blurDataUrl: row.blurDataUrl ?? null,
        dominantHex: row.dominantHex ?? null,
      });
  }
  return covers;
}

/**
 * Gallery covers for works that have no primary image of their own, so a list card shows the same
 * photo as the work's page. Works with a primary image are left alone.
 */
async function coverImagesForWorksWithoutPrimary(
  db: Database,
  rows: SelectedArtworkRow[],
  resolveMediaUrl: ResolveArtworkMediaUrl,
): Promise<Map<string, ArtworkImageReadModel>> {
  const missing = rows
    .filter((row) => !resolveMediaUrl(row.primaryImageUrl))
    .map((row) => row.artworkId);
  if (missing.length === 0) return new Map();
  const stored = await db
    .select({
      artworkId: shopArtworkImage.artworkId,
      mediaKey: shopArtworkImage.mediaKey,
      blurDataUrl: shopMediaAsset.blurDataUrl,
      dominantHex: shopMediaAsset.dominantHex,
    })
    .from(shopArtworkImage)
    .leftJoin(shopMediaAsset, eq(shopArtworkImage.mediaKey, shopMediaAsset.key))
    .where(inArray(shopArtworkImage.artworkId, missing))
    .orderBy(asc(shopArtworkImage.position));
  return firstImageByArtworkId(stored, resolveMediaUrl);
}

/**
 * The stored preview and main colour of each work's primary picture, by artwork id. A work whose
 * primary picture has no asset row (a seed path, an external address) is absent.
 */
async function primaryImageAssetsByArtworkId(
  db: Database,
  rows: SelectedArtworkRow[],
): Promise<Map<string, NonNullable<ArtworkCatalogueRow["primaryImageAsset"]>>> {
  const keys = [
    ...new Set(rows.flatMap((row) => (row.primaryImageUrl ? [row.primaryImageUrl] : []))),
  ];
  if (keys.length === 0) return new Map();
  const assets = await db
    .select({
      key: shopMediaAsset.key,
      blurDataUrl: shopMediaAsset.blurDataUrl,
      dominantHex: shopMediaAsset.dominantHex,
    })
    .from(shopMediaAsset)
    .where(inArray(shopMediaAsset.key, keys));
  const byKey = new Map(assets.map((asset) => [asset.key, asset]));
  const out = new Map<string, NonNullable<ArtworkCatalogueRow["primaryImageAsset"]>>();
  for (const row of rows) {
    const asset = row.primaryImageUrl ? byKey.get(row.primaryImageUrl) : undefined;
    if (asset) out.set(row.artworkId, asset);
  }
  return out;
}

/**
 * For proof and companion listings, the slug of the main run they hang from, keyed by artwork id.
 * A listing that is itself a main run (or an original) is absent: its own slug names the work.
 */
export async function workSlugsByArtworkId(
  db: Database,
  artworkIds: string[],
): Promise<Map<string, string>> {
  if (artworkIds.length === 0) return new Map();
  const main = alias(shopArtwork, "work_main_run");
  const rows = await db
    .select({ artworkId: shopArtwork.id, mainSlug: main.slug })
    .from(shopArtwork)
    .innerJoin(main, eq(main.id, shopArtwork.mainRunArtworkId))
    .where(inArray(shopArtwork.id, artworkIds));
  return new Map(rows.map((row) => [row.artworkId, row.mainSlug]));
}

/** Edition availability and missing covers are loaded in one batch for the whole page of rows. */
export async function toPublicArtworkSummaries(
  db: Database,
  rows: SelectedArtworkRow[],
  resolveMediaUrl: ResolveArtworkMediaUrl,
): Promise<ArtworkSummaryReadModel[]> {
  const [editionCounts, covers, primaryAssets, cardLines, workSlugs] = await Promise.all([
    editionCountsByArtworkId(
      db,
      rows.map((row) => row.artworkId),
    ),
    coverImagesForWorksWithoutPrimary(db, rows, resolveMediaUrl),
    primaryImageAssetsByArtworkId(db, rows),
    editionCardLines(
      createDrizzleEditionCardFactsReader(db),
      rows.map((row) => row.artworkId),
    ),
    workSlugsByArtworkId(
      db,
      rows.map((row) => row.artworkId),
    ),
  ]);
  return rows.map((row) => {
    const cover = covers.get(row.artworkId);
    return toPublicArtworkSummary(
      toArtworkCatalogueRow(
        row,
        editionCounts,
        resolveMediaUrl,
        cover ? [cover] : [],
        primaryAssets.get(row.artworkId) ?? null,
      ),
      cardLines.get(row.artworkId) ?? null,
      workSlugs.get(row.artworkId) ?? row.slug,
    );
  });
}
