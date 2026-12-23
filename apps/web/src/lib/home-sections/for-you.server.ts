import "server-only";

import { fetchHomeLots } from "@/components/sections/home/home-fetchers";
import { cachedResolveArtistNames } from "@/lib/data/artist-names.server";
import { getServerCategoryInterests } from "@/lib/data/http/category-interests.server";
import { getPublicCategories } from "@/lib/data/http/public-catalogue.server";
import { getLotMediaTreatments } from "@/lib/departments/lot-media-treatments.server";
import { FOR_YOU_LOT_COUNT, type ForYouInterest, pickForYouRow } from "@/lib/home-sections/for-you";
import { homeLotCard } from "@/lib/home-sections/lot-card";

/**
 * The For you row for the signed-in buyer: their own interests (read with their session), then
 * public lots only. The lots come from the anonymous public list, so the row can never show a
 * private sale, an unannounced sale or an unpublished lot.
 */
export async function loadForYouRow(now: Date = new Date()) {
  const [state, categories, treatments] = await Promise.all([
    getServerCategoryInterests(),
    getPublicCategories(),
    getLotMediaTreatments(),
  ]);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const interests: ForYouInterest[] = state.categoryIds.flatMap((categoryId) => {
    const department = names.get(categoryId);
    return department ? [{ categoryId, department }] : [];
  });
  if (interests.length === 0) return null;

  const lotsFor = async ({ categoryId }: ForYouInterest) => {
    const lots = await fetchHomeLots({
      categoryId,
      statuses: ["active", "scheduled"],
      sort: "endingAsc",
      limit: FOR_YOU_LOT_COUNT,
    });
    const artistNames = await cachedResolveArtistNames(lots.map((lot) => lot.artistId));
    return lots.map((lot) => ({ lot, artistNames }));
  };
  return pickForYouRow(interests, lotsFor, ({ lot, artistNames }) =>
    homeLotCard(lot, null, artistNames, now, treatments),
  );
}
