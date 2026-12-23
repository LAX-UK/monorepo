import { artistCardCaption } from "@/lib/artists/artist-card-caption";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import type { HomeArtistCard } from "@/lib/home-sections/types";
import { artistProfileHref } from "@/lib/marketing/catalog-links";
import { marketingArtistFactsLine } from "@auction/marketing-ui/marketing-artist-facts";
import type { PublicArtistDirectoryRow } from "@auction/types";

/**
 * Artists the section's subtitle describes: "with works on sale or recently sold". Only a row with
 * a `featuredWorkImageUrl` (the next lot on sale, else the latest sold lot) qualifies, which also
 * means the card can be drawn with a picture. `resultCount` is not enough: it counts every ended
 * lot, unsold ones included, so an artist whose works all went unsold would match yet have
 * nothing to show. An artist with only a portrait and no work on sale or sold does not match the
 * subtitle either, so is left out. `workImageUrl` is never a fallback, as it can be an unsold
 * lot. Directory order is kept. `null` below the minimum.
 */
export function buildHomeArtists(
  rows: readonly PublicArtistDirectoryRow[],
): HomeArtistCard[] | null {
  const shown = rows
    .filter((row) => Boolean(row.featuredWorkImageUrl))
    .slice(0, HOME_SECTION_LIMITS.artists.max)
    .map(
      (row): HomeArtistCard => ({
        id: row.id,
        name: row.displayName,
        href: artistProfileHref({ id: row.id, name: row.displayName }),
        facts: marketingArtistFactsLine({
          nationality: row.nationality,
          birthYear: row.birthYear,
          deathYear: row.deathYear,
        }),
        caption: artistCardCaption(row),
        portraitUrl: row.portraitUrl ?? row.heroImageUrl ?? null,
        workImageUrl: row.featuredWorkImageUrl,
      }),
    );
  return shown.length >= HOME_SECTION_LIMITS.artists.min ? shown : null;
}
