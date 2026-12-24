import { formatArtworkDimensionsCm, publicEditionAvailability } from "@auction/shop-domain";
import { listPlate, listPreview } from "@auction/types";
import type {
  ArtworkDetailReadModel,
  ArtworkImageReadModel,
  ArtworkSummaryReadModel,
} from "../application/read-models/catalogue.read-model.js";

export type ArtworkCatalogueRow = {
  slug: string;
  title: string;
  description: string | null;
  primaryImageUrl: string | null;
  /** The stored preview and main colour of the primary picture; list reads only. */
  primaryImageAsset?: Pick<ArtworkImageReadModel, "blurDataUrl" | "dominantHex"> | null;
  images: ArtworkImageReadModel[];
  artistName: string;
  artistSlug: string;
  saleState: "for_sale" | "price_on_application" | "sold";
  dimensions: string | null;
  heightCm: number | null;
  widthCm: number | null;
  depthCm: number | null;
  medium: string | null;
  yearCreated: number | null;
  objectType:
    | "painting"
    | "work_on_paper"
    | "sculpture"
    | "photography"
    | "print"
    | "mixed_media"
    | null;
  rarity: "unique" | "limited_edition" | "open_edition" | null;
  hasCertificate: boolean;
  provenance: string | null;
  exhibitionHistory: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: Date;
  /** When the work was first listed. */
  listedAt: Date;
  salesChannel: "shop" | "art";
  eligibleForEditionAllocation: boolean;
  printPricePence: number | null;
  totalEditionCount: number;
  availableEditionCount: number;
  /** Detail reads only; list rows leave them unset. */
  printPaper?: string | null;
  printSize?: string | null;
  sourceOriginalSlug?: string | null;
  edition?: ArtworkDetailReadModel["edition"];
};

export function parseDbNumeric(value: string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dimensionsCmDisplay(row: ArtworkCatalogueRow): string | null {
  return (
    formatArtworkDimensionsCm({
      heightCm: row.heightCm,
      widthCm: row.widthCm,
      depthCm: row.depthCm,
    }) ?? row.dimensions
  );
}

function primaryImageUrl(row: ArtworkCatalogueRow): string | null {
  if (row.images.length > 0) {
    return row.images[0]?.url ?? row.primaryImageUrl;
  }
  return row.primaryImageUrl;
}

/**
 * The preview and colour a card draws under the picture it shows: the first gallery image when
 * the row has one (it is the picture `imageUrl` names), otherwise the primary picture's asset.
 * The preview is dropped when it is too large for a list.
 */
function cardImagePreview(row: ArtworkCatalogueRow) {
  const source = row.images[0] ?? row.primaryImageAsset;
  return {
    imageBlurDataUrl: listPreview(source?.blurDataUrl),
    imagePlate: listPlate(source?.dominantHex),
  };
}

export function toPublicArtworkSummary(
  row: ArtworkCatalogueRow,
  editionCardLine: string | null = null,
  workSlug: string = row.slug,
): ArtworkSummaryReadModel {
  return {
    slug: row.slug,
    title: row.title,
    artistName: row.artistName,
    artistSlug: row.artistSlug,
    imageUrl: primaryImageUrl(row),
    ...cardImagePreview(row),
    saleState: row.saleState,
    dimensions: row.dimensions,
    dimensionsCmDisplay: dimensionsCmDisplay(row),
    medium: row.medium,
    yearCreated: row.yearCreated,
    objectType: row.objectType,
    rarity: row.rarity,
    salesChannel: row.salesChannel,
    eligibleForEditionAllocation: row.eligibleForEditionAllocation,
    printPricePence: row.printPricePence,
    updatedAt: row.updatedAt.toISOString(),
    listedAt: row.listedAt.toISOString(),
    editionCardLine,
    workSlug,
    availability: publicEditionAvailability({
      eligibleForEditionAllocation: row.eligibleForEditionAllocation,
      totalEditionCount: row.totalEditionCount,
      availableEditionCount: row.availableEditionCount,
    }),
  };
}

export function toPublicArtworkDetail(row: ArtworkCatalogueRow): ArtworkDetailReadModel {
  // A work's page carries every picture's own preview in `images`, so the card's pair is left
  // off. An older work with no gallery rows keeps it: the stage has nothing else to draw under
  // its one picture.
  const {
    imageBlurDataUrl: _preview,
    imagePlate: _plate,
    ...withoutPair
  } = toPublicArtworkSummary(row);
  const summary = row.images.length === 0 ? toPublicArtworkSummary(row) : withoutPair;
  return {
    ...summary,
    description: row.description,
    images: row.images,
    heightCm: row.heightCm,
    widthCm: row.widthCm,
    depthCm: row.depthCm,
    hasCertificate: row.hasCertificate,
    printPaper: row.printPaper?.trim() || null,
    printSize: row.printSize?.trim() || null,
    sourceOriginalSlug: row.sourceOriginalSlug ?? null,
    provenance: row.provenance,
    exhibitionHistory: row.exhibitionHistory,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    ...(row.edition !== undefined ? { edition: row.edition } : {}),
  };
}
