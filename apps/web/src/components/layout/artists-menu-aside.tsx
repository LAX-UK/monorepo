import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "@auction/marketing-ui/header/marketing-mega-menu-artist-row";
import { marketingArtistInitials } from "@auction/marketing-ui/marketing-artist-initials";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";

/** Where "View all featured" goes. */
const FEATURED_ARTISTS_HREF = "/artists/featured";

/** The picture is fetched at 2x the menu card's 152px frame. */
const TILE_PICTURE_WIDTH = 384;

/** Where the image route serves the picture from, or null when it cannot resize it. */
function tilePictureSrc(url: string): string | null {
  const set = nextImageSrcSet(resolveMediaSrc(url), [TILE_PICTURE_WIDTH]);
  return set ? set.replace(/ \d+w$/, "") : null;
}

/**
 * A tile's picture, drawn with no client code so the header adds none to the pages that carry it.
 * A portrait or hero is a plain `<img>` stacked over the hatched initials placeholder: a loaded
 * picture covers the placeholder; a failed one (empty alt text, so the browser paints nothing for
 * it) lets the initials show through. A work is drawn on its own so the mat shows around it
 * whole; if it fails to load the bare mat remains. (An `<object>` cannot do this: the image route
 * answers with `Content-Disposition: attachment` and a sandbox CSP, so the browser paints neither
 * the picture nor the object's fallback.) The picture is lazy, so it is not requested while its
 * tile is not displayed. The card's link names the artist, so the picture is hidden from
 * assistive tech.
 */
function tilePicture(tile: MenuArtistTile, src: string, fit: "cover" | "contain") {
  const picture = (
    <img
      src={src}
      alt=""
      aria-hidden
      loading="lazy"
      decoding="async"
      className={`absolute inset-0 size-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
    />
  );
  if (fit === "contain") return picture;
  return (
    <>
      <MediaPlaceholder fill monogram={marketingArtistInitials(tile.name)} title={tile.name} />
      {picture}
    </>
  );
}

/**
 * The shared row's view of a menu artist: a portrait or hero fills the frame, a work sits on the
 * mat. With no usable picture the card draws its own initials placeholder.
 */
function toMegaMenuArtistTile(tile: MenuArtistTile): MarketingMegaMenuArtistTile {
  const { picture } = tile;
  const src = picture.url === null ? null : tilePictureSrc(picture.url);
  const base = { id: tile.id, href: tile.href, name: tile.name, detail: tile.subline };
  if (!src) return base;
  return picture.source === "work"
    ? { ...base, work: tilePicture(tile, src, "contain") }
    : { ...base, portrait: tilePicture(tile, src, "cover") };
}

/**
 * The Artists panel's picture tiles, drawn on the server so the pictures add no code to the
 * pages that carry the header.
 */
export function ArtistsMenuAside({ artists }: { artists: readonly MenuArtistTile[] }) {
  return (
    <MarketingMegaMenuArtistRow
      heading="Featured artists"
      viewAllHref={FEATURED_ARTISTS_HREF}
      viewAllLabel="View all featured"
      tiles={artists.map(toMegaMenuArtistTile)}
    />
  );
}

/**
 * Puts the picture tiles beside the Artists links. With no artists the sections come back as
 * they are, so the panel stays today's plain list.
 */
export function withArtistsMenuAside(
  sections: MegaMenuSection[],
  artists: readonly MenuArtistTile[],
): MegaMenuSection[] {
  if (artists.length === 0) return sections;
  const aside = <ArtistsMenuAside artists={artists} />;
  return sections.map((section) => (section.id === "artists" ? { ...section, aside } : section));
}
