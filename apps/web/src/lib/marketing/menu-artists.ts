import { artistProfileHref } from "@/lib/marketing/catalog-links";
import { formatMarketingArtistLifespan } from "@auction/marketing-ui/marketing-artist-facts";
import {
  type ArtistKind,
  CREATOR_KIND_CONFIG,
  type PublicArtistDirectoryRow,
  isOrganisationKind,
} from "@auction/types";

/** Tiles the Artists menu can show at its widest. */
export const MENU_ARTIST_LIMIT = 6;

/**
 * Where a tile's picture comes from. A `work` picture is a lot photograph, shown whole on the
 * work mat; a portrait or hero picture fills the frame.
 */
export type MenuArtistPicture =
  | { source: "portrait" | "hero" | "work"; url: string }
  | { source: "none"; url: null };

/** One artist in the Artists menu, ready to draw. */
export type MenuArtistTile = {
  id: string;
  name: string;
  href: string;
  picture: MenuArtistPicture;
  /** The line under the name: nationality and dates, or the kind's label; null when neither. */
  subline: string | null;
};

type PictureFields = Pick<
  PublicArtistDirectoryRow,
  "portraitUrl" | "heroImageUrl" | "workImageUrl"
>;
type SublineFields = Pick<
  PublicArtistDirectoryRow,
  "kind" | "nationality" | "birthYear" | "deathYear"
>;

function present(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  return trimmed ? trimmed : null;
}

/** Portrait, then hero picture, then a work picture, then none. */
export function pickMenuArtistPicture(artist: PictureFields): MenuArtistPicture {
  const candidates = [
    ["portrait", present(artist.portraitUrl)],
    ["hero", present(artist.heroImageUrl)],
    ["work", present(artist.workImageUrl)],
  ] as const;
  for (const [source, url] of candidates) {
    if (url) return { source, url };
  }
  return { source: "none", url: null };
}

function kindLabel(kind: ArtistKind | undefined): string | null {
  return kind ? CREATOR_KIND_CONFIG[kind].label : null;
}

/**
 * People read "British, b. 1971" or "Danish, 1902–1979". Organisations (brands, marques,
 * manufacturers and the like) read as their kind. A person with neither nationality nor dates
 * falls back to the kind's label, except a plain artist, who needs none.
 */
export function menuArtistSubline(artist: SublineFields): string | null {
  if (isOrganisationKind(artist.kind)) return kindLabel(artist.kind);
  const parts = [
    artist.nationality?.trim(),
    formatMarketingArtistLifespan(artist.birthYear, artist.deathYear),
  ].filter((part): part is string => Boolean(part));
  if (parts.length > 0) return parts.join(", ");
  return artist.kind && artist.kind !== "artist" ? kindLabel(artist.kind) : null;
}

export function toMenuArtistTile(row: PublicArtistDirectoryRow): MenuArtistTile {
  return {
    id: row.id,
    name: row.displayName,
    href: artistProfileHref({ id: row.id, name: row.displayName }),
    picture: pickMenuArtistPicture(row),
    subline: menuArtistSubline(row),
  };
}

/**
 * The menu's artists: every featured artist first (a featured artist with no picture still gets
 * a tile and shows the placeholder), then, up to `limit`, artists with lots on sale or coming
 * up who have a picture. Both lists arrive in the API's order (most lots, then name); nobody
 * appears twice.
 */
export function selectMenuArtists(
  featured: readonly PublicArtistDirectoryRow[],
  upcoming: readonly PublicArtistDirectoryRow[],
  limit: number = MENU_ARTIST_LIMIT,
): MenuArtistTile[] {
  const seen = new Set<string>();
  const tiles: MenuArtistTile[] = [];
  const add = (row: PublicArtistDirectoryRow): void => {
    if (tiles.length >= limit || seen.has(row.id)) return;
    seen.add(row.id);
    tiles.push(toMenuArtistTile(row));
  };
  for (const row of featured) add(row);
  for (const row of upcoming) {
    if (pickMenuArtistPicture(row).source !== "none") add(row);
  }
  return tiles;
}
