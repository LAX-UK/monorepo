import {
  type GalleryImage,
  type ItemSubmission,
  type Lot,
  type Sale,
  type SaleCoverSlotAssets,
  type SaleDayMedia,
  type SaleDayMediaRef,
  type SaleDayPhoto,
  listPreview,
} from "@auction/types";
import type { IMediaAssetEnricher } from "../services/interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "../services/interfaces/media-url-resolver.js";
import type { MediaAssetRecord } from "../services/media-asset-enricher.js";
import type { ReadableLot } from "./public-lot-parties.js";
import { collectCoverSlotKeys } from "./sale-cover-assets.js";

function collectUniqueKeys(keys: readonly string[]): string[] {
  const out = new Set<string>();
  for (const key of keys) {
    const trimmed = key.trim();
    if (trimmed) out.add(trimmed);
  }
  return [...out];
}

function collectLotImageKeys(lots: readonly Pick<Lot, "images">[]): string[] {
  return collectUniqueKeys(lots.flatMap((row) => row.images));
}

function collectSaleCoverKeys(sales: readonly Sale[]): string[] {
  return collectUniqueKeys(sales.flatMap((row) => row.coverImages));
}

function collectSaleCoverSlotKeys(sales: readonly Sale[]): string[] {
  return collectUniqueKeys(sales.flatMap((row) => collectCoverSlotKeys(row)));
}

/** Cover slots with resolved addresses and the measured scrim, by sale id. */
async function presentCoverSlots(
  enricher: IMediaAssetEnricher | undefined,
  sales: readonly Sale[],
  resolvedMap: Map<string, string>,
): Promise<Map<string, SaleCoverSlotAssets> | undefined> {
  if (!enricher?.buildCoverSlotAssets) return undefined;
  return enricher.buildCoverSlotAssets(sales, (key) => resolvedMap.get(key.trim()) ?? key);
}

function collectSaleDayImageKeys(sales: readonly Sale[]): string[] {
  return collectUniqueKeys(
    sales.flatMap((row) =>
      (row.dayImages ?? []).flatMap((r) => {
        const keys = [r.key];
        if (r.mediaType === "video" && "posterKey" in r && r.posterKey) keys.push(r.posterKey);
        return keys;
      }),
    ),
  );
}

/**
 * Resolve day-media refs into enriched SaleDayMedia[].
 * Videos get src + optional posterSrc only (no image enrichment).
 * Images get enriched GalleryImage merged with caption/alt.
 */
function mergeDayMediaAssets(
  refs: SaleDayMediaRef[],
  resolvedMap: Map<string, string>,
  enrichedImages: (GalleryImage | undefined)[],
): SaleDayMedia[] {
  return refs.map((ref, i) => {
    if (ref.mediaType === "video") {
      const src = resolvedMap.get(ref.key.trim()) ?? ref.key;
      const posterSrc =
        "posterKey" in ref && ref.posterKey
          ? (resolvedMap.get(ref.posterKey.trim()) ?? ref.posterKey)
          : undefined;
      const video: import("@auction/types").SaleDayVideo = {
        mediaType: "video",
        src,
        ...(posterSrc ? { posterSrc } : {}),
        ...(ref.caption ? { caption: ref.caption } : {}),
      };
      return video;
    }
    const resolvedSrc = resolvedMap.get(ref.key.trim()) ?? ref.key;
    const asset = enrichedImages[i];
    const photo: SaleDayPhoto = {
      ...(asset ?? {}),
      src: asset?.src ?? resolvedSrc,
      mediaType: "image",
      ...(ref.caption ? { caption: ref.caption } : {}),
      ...(!asset?.alt && ref.alt ? { alt: ref.alt } : {}),
    };
    return photo;
  });
}

/**
 * A list carries a picture's preview only when it is small (`listPreview`); a larger one is left
 * off and the card draws the picture's main colour instead. Pure: the input is not changed.
 */
export function withListPreviews(assets: GalleryImage[]): GalleryImage[] {
  return assets.map(({ blurDataURL, ...rest }) => {
    const preview = listPreview(blurDataURL);
    return preview ? { ...rest, blurDataURL: preview } : rest;
  });
}

async function enrichImageAssets(
  enricher: IMediaAssetEnricher | undefined,
  keys: readonly string[],
  resolved: readonly string[],
) {
  if (!enricher) return undefined;
  return enricher.buildGalleryImages(keys, resolved);
}

async function buildGalleryFromBatch(
  enricher: IMediaAssetEnricher | undefined,
  keys: readonly string[],
  resolvedUrls: readonly string[],
  assetLookup: Map<string, MediaAssetRecord>,
): Promise<GalleryImage[] | undefined> {
  if (!enricher) return undefined;
  return enricher.buildGalleryImagesWithLookup(keys, resolvedUrls, assetLookup);
}

async function resolveKeysBatch(
  resolver: IMediaUrlResolver | undefined,
  keys: readonly string[],
): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  if (!resolver) {
    return new Map(keys.map((key) => [key, key]));
  }
  return resolver.resolveManyUnique(keys);
}

function applyResolvedKeys(keys: readonly string[], resolved: Map<string, string>): string[] {
  return keys.map((key) => resolved.get(key.trim()) ?? key);
}

export async function presentLotImages<T extends ReadableLot>(
  resolver: IMediaUrlResolver | undefined,
  row: T,
  enricher?: IMediaAssetEnricher,
): Promise<T> {
  const keys = row.images;
  if (!resolver) {
    const imageAssets = await enrichImageAssets(enricher, keys, keys);
    return imageAssets ? { ...row, imageAssets } : row;
  }
  const resolvedMap = await resolveKeysBatch(resolver, keys);
  const images = applyResolvedKeys(keys, resolvedMap);
  const imageAssets = await enrichImageAssets(enricher, keys, images);
  return imageAssets ? { ...row, images, imageAssets } : { ...row, images };
}

export async function presentLotsImages<
  T extends { images: string[]; imageAssets?: GalleryImage[] },
>(
  resolver: IMediaUrlResolver | undefined,
  rows: T[],
  enricher?: IMediaAssetEnricher,
): Promise<T[]> {
  if (rows.length === 0) return [];
  const allKeys = collectLotImageKeys(rows);
  const [resolvedMap, assetLookup] = await Promise.all([
    resolveKeysBatch(resolver, allKeys),
    enricher ? enricher.lookupByKeys(allKeys) : Promise.resolve(new Map()),
  ]);

  return Promise.all(
    rows.map(async (row) => {
      const keys = row.images;
      if (!resolver && !enricher) return row;
      const images = resolver ? applyResolvedKeys(keys, resolvedMap) : keys;
      const imageAssets = enricher
        ? await buildGalleryFromBatch(enricher, keys, images, assetLookup)
        : await enrichImageAssets(enricher, keys, images);
      return imageAssets
        ? { ...row, images, imageAssets: withListPreviews(imageAssets) }
        : { ...row, images };
    }),
  );
}

export async function presentSaleImages(
  resolver: IMediaUrlResolver | undefined,
  row: Sale,
  enricher?: IMediaAssetEnricher,
): Promise<Sale> {
  const coverKeys = row.coverImages;
  const dayRefs = row.dayImages ?? [];
  const allKeys = collectUniqueKeys([
    ...coverKeys,
    ...collectSaleDayImageKeys([row]),
    ...collectSaleCoverSlotKeys([row]),
  ]);

  const resolvedMap = await resolveKeysBatch(resolver, allKeys);
  const coverImages = applyResolvedKeys(coverKeys, resolvedMap);
  const coverImageAssets = await enrichImageAssets(enricher, coverKeys, coverImages);
  const coverSlotAssets = (await presentCoverSlots(enricher, [row], resolvedMap))?.get(row.id);

  let dayImageAssets: SaleDayMedia[] | undefined;
  if (dayRefs.length > 0) {
    const imageRefs = dayRefs.filter((r) => r.mediaType !== "video");
    const imageKeys = imageRefs.map((r) => r.key);
    const rawImageAssets =
      imageKeys.length > 0
        ? await enrichImageAssets(enricher, imageKeys, applyResolvedKeys(imageKeys, resolvedMap))
        : undefined;
    // Build a per-ref enriched image array aligned with dayRefs (videos get undefined)
    let enrichedIdx = 0;
    const enrichedImages = dayRefs.map((r) =>
      r.mediaType === "video" ? undefined : (rawImageAssets?.[enrichedIdx++] ?? undefined),
    );
    dayImageAssets = mergeDayMediaAssets(dayRefs, resolvedMap, enrichedImages);
  }

  return {
    ...row,
    ...(resolver ? { coverImages } : {}),
    ...(coverImageAssets ? { coverImageAssets } : {}),
    ...(coverSlotAssets ? { coverSlotAssets } : {}),
    ...(dayImageAssets ? { dayImageAssets } : {}),
  };
}

/** Admin edit: keep raw storage keys and expose resolved URLs for thumbnails. */
export type SaleAdminImages = Sale & {
  coverImagePresentedUrls: string[];
  /** Resolved preview URLs for each day-photo ref, aligned with `Sale.dayImages`. */
  dayImagePresentedUrls: string[];
};

export async function presentSaleAdminImages(
  resolver: IMediaUrlResolver | undefined,
  row: Sale,
  enricher?: IMediaAssetEnricher,
): Promise<SaleAdminImages> {
  const coverKeys = row.coverImages;
  const dayRefs = row.dayImages ?? [];
  const dayKeys = dayRefs.map((r) => r.key);
  const allKeys = collectUniqueKeys([
    ...coverKeys,
    ...collectSaleDayImageKeys([row]),
    ...collectSaleCoverSlotKeys([row]),
  ]);

  const resolvedMap = await resolveKeysBatch(resolver, allKeys);
  const coverSlotAssets = (await presentCoverSlots(enricher, [row], resolvedMap))?.get(row.id);

  const coverImagePresentedUrls = resolver
    ? applyResolvedKeys(coverKeys, resolvedMap)
    : coverKeys.map((k) => k);

  const dayImagePresentedUrls = resolver
    ? applyResolvedKeys(dayKeys, resolvedMap)
    : dayKeys.map((k) => k);

  const coverImageAssets = await enrichImageAssets(enricher, coverKeys, coverImagePresentedUrls);

  let dayImageAssets: SaleDayMedia[] | undefined;
  if (dayRefs.length > 0) {
    const imageRefs = dayRefs.filter((r) => r.mediaType !== "video");
    const imageKeys = imageRefs.map((r) => r.key);
    const rawImageAssets =
      imageKeys.length > 0
        ? await enrichImageAssets(enricher, imageKeys, applyResolvedKeys(imageKeys, resolvedMap))
        : undefined;
    let enrichedIdx = 0;
    const enrichedImages = dayRefs.map((r) =>
      r.mediaType === "video" ? undefined : (rawImageAssets?.[enrichedIdx++] ?? undefined),
    );
    dayImageAssets = mergeDayMediaAssets(dayRefs, resolvedMap, enrichedImages);
  }

  return {
    ...row,
    coverImages: coverKeys,
    coverImagePresentedUrls,
    dayImagePresentedUrls,
    ...(coverSlotAssets ? { coverSlotAssets } : {}),
    ...(coverImageAssets ? { coverImageAssets } : {}),
    ...(dayImageAssets ? { dayImageAssets } : {}),
  };
}

/** Admin edit: keep raw storage keys and expose resolved URLs for thumbnails. */
export type LotAdminImages = Lot & {
  imagePresentedUrls: string[];
};

export async function presentLotAdminImages(
  resolver: IMediaUrlResolver | undefined,
  row: Lot,
  enricher?: IMediaAssetEnricher,
): Promise<LotAdminImages> {
  const keys = row.images;
  const resolvedMap = await resolveKeysBatch(resolver, keys);
  const imagePresentedUrls = resolver ? applyResolvedKeys(keys, resolvedMap) : keys.map((k) => k);
  const imageAssets = await enrichImageAssets(enricher, keys, imagePresentedUrls);
  return {
    ...row,
    images: keys,
    imagePresentedUrls,
    ...(imageAssets ? { imageAssets } : {}),
  };
}

type ImageCarrier = { images: string[]; imageAssets?: GalleryImage[] };

/**
 * Presents each sale's cover and preview lots. `extras` are other picture carriers of the same sale
 * (a results summary's top lots): their keys join the one batch, so they cost no extra lookup.
 */
export async function presentSalesWithLotsImages<
  L extends ReadableLot,
  X extends ImageCarrier = ImageCarrier,
>(
  resolver: IMediaUrlResolver | undefined,
  rows: { sale: Sale; lots: L[]; extras?: X[] }[],
  enricher?: IMediaAssetEnricher,
): Promise<{ sale: Sale; lots: L[]; extras?: X[] }[]> {
  if (!resolver && !enricher) return rows;
  if (rows.length === 0) return [];

  const saleKeys = collectSaleCoverKeys(rows.map((r) => r.sale));
  const saleDayKeys = collectSaleDayImageKeys(rows.map((r) => r.sale));
  const lotKeys = collectLotImageKeys(rows.flatMap((r) => [...r.lots, ...(r.extras ?? [])]));
  const slotKeys = collectSaleCoverSlotKeys(rows.map((r) => r.sale));
  const allKeys = collectUniqueKeys([...saleKeys, ...saleDayKeys, ...lotKeys, ...slotKeys]);

  const [resolvedMap, assetLookup] = await Promise.all([
    resolveKeysBatch(resolver, allKeys),
    enricher ? enricher.lookupByKeys(allKeys) : Promise.resolve(new Map()),
  ]);
  const coverSlotsBySale = await presentCoverSlots(
    enricher,
    rows.map((r) => r.sale),
    resolvedMap,
  );

  return Promise.all(
    rows.map(async ({ sale, lots, extras }) => {
      const coverKeys = sale.coverImages;
      const coverImages = resolver ? applyResolvedKeys(coverKeys, resolvedMap) : coverKeys;
      const coverImageAssets = enricher
        ? await buildGalleryFromBatch(enricher, coverKeys, coverImages, assetLookup)
        : await enrichImageAssets(enricher, coverKeys, coverImages);

      const dayRefs = sale.dayImages ?? [];
      let dayImageAssets: SaleDayMedia[] | undefined;
      if (dayRefs.length > 0) {
        const imageRefs = dayRefs.filter((r) => r.mediaType !== "video");
        const imageKeys = imageRefs.map((r) => r.key);
        const rawDayAssets =
          imageKeys.length > 0
            ? enricher
              ? await buildGalleryFromBatch(
                  enricher,
                  imageKeys,
                  applyResolvedKeys(imageKeys, resolvedMap),
                  assetLookup,
                )
              : await enrichImageAssets(
                  enricher,
                  imageKeys,
                  applyResolvedKeys(imageKeys, resolvedMap),
                )
            : undefined;
        let enrichedIdx = 0;
        const enrichedImages = dayRefs.map((r) =>
          r.mediaType === "video" ? undefined : (rawDayAssets?.[enrichedIdx++] ?? undefined),
        );
        dayImageAssets = mergeDayMediaAssets(dayRefs, resolvedMap, enrichedImages);
      }

      const presentCarrier = async <T extends ImageCarrier>(row: T): Promise<T> => {
        const keys = row.images;
        const images = resolver ? applyResolvedKeys(keys, resolvedMap) : keys;
        const imageAssets = enricher
          ? await buildGalleryFromBatch(enricher, keys, images, assetLookup)
          : await enrichImageAssets(enricher, keys, images);
        return imageAssets
          ? { ...row, images, imageAssets: withListPreviews(imageAssets) }
          : { ...row, images };
      };
      const presentedLots = await Promise.all(lots.map(presentCarrier));
      const presentedExtras = extras ? await Promise.all(extras.map(presentCarrier)) : undefined;

      const slotAssets = coverSlotsBySale?.get(sale.id);
      return {
        sale: {
          ...sale,
          coverImages,
          ...(coverImageAssets ? { coverImageAssets } : {}),
          ...(slotAssets ? { coverSlotAssets: slotAssets } : {}),
          ...(dayImageAssets ? { dayImageAssets } : {}),
        },
        lots: presentedLots,
        ...(presentedExtras ? { extras: presentedExtras } : {}),
      };
    }),
  );
}

export async function presentSubmissionImages(
  resolver: IMediaUrlResolver | undefined,
  row: ItemSubmission,
  enricher?: IMediaAssetEnricher,
): Promise<ItemSubmission> {
  const keys = row.images;
  if (!resolver) {
    const imageAssets = await enrichImageAssets(enricher, keys, keys);
    return imageAssets ? { ...row, imageAssets } : row;
  }
  const resolvedMap = await resolveKeysBatch(resolver, keys);
  const images = applyResolvedKeys(keys, resolvedMap);
  const imageAssets = await enrichImageAssets(enricher, keys, images);
  return imageAssets ? { ...row, images, imageAssets } : { ...row, images };
}

export async function presentSubmissionsImages(
  resolver: IMediaUrlResolver | undefined,
  rows: ItemSubmission[],
  enricher?: IMediaAssetEnricher,
): Promise<ItemSubmission[]> {
  return Promise.all(rows.map((row) => presentSubmissionImages(resolver, row, enricher)));
}
