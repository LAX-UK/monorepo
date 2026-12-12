import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "@auction/marketing-ui/header/marketing-mega-menu-artist-row";
import { marketingArtistInitials } from "@auction/marketing-ui/marketing-artist-card";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";

/** Where "View all featured" goes. */
const FEATURED_ARTISTS_HREF = "/artists/featured";

/** The tile picture's width: the menu card's 152px frame, and the sizes at 1x and 2x. */
const TILE_PICTURE_SIZES = "152px";
const TILE_PICTURE_WIDTHS = [192, 384] as const;

/**
 * A tile's picture, drawn with no client code so the header adds none to the pages that carry it.
 * The hatched placeholder with the artist's initials sits under a plain lazy `<img>`: while the
 * file is on its way, and if it never loads, the placeholder shows. The picture has no alt (the
 * card's link names the artist), so a failed one draws nothing rather than a broken-image icon.
 * A work picture sits whole on the paper mat, which a hatch under it would show through, so it
 * has no underlay and a failed one leaves the plain mat.
 */
function tilePicture(tile: MenuArtistTile, url: string, underlay: boolean) {
  const src = resolveMediaSrc(url);
  return (
    <div className="relative size-full">
      {underlay ? (
        <MediaPlaceholder fill monogram={marketingArtistInitials(tile.name)} title={tile.name} />
      ) : null}
      {src ? (
        <img
          src={src}
          srcSet={nextImageSrcSet(src, TILE_PICTURE_WIDTHS) || undefined}
          sizes={TILE_PICTURE_SIZES}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </div>
  );
}

/** The shared row's view of a menu artist: a portrait or hero fills the frame, a work sits on the mat. */
export function toMegaMenuArtistTile(tile: MenuArtistTile): MarketingMegaMenuArtistTile {
  const { picture } = tile;
  return {
    id: tile.id,
    href: tile.href,
    name: tile.name,
    detail: tile.subline,
    ...(picture.source === "work" ? { work: tilePicture(tile, picture.url, false) } : {}),
    ...(picture.source === "portrait" || picture.source === "hero"
      ? { portrait: tilePicture(tile, picture.url, true) }
      : {}),
  };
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
