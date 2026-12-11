import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { MediaImage } from "@/components/ui/media-image";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "@auction/marketing-ui/header/marketing-mega-menu-artist-row";
import { marketingArtistInitials } from "@auction/marketing-ui/marketing-artist-card";

/** Where "View all featured" goes. */
const FEATURED_ARTISTS_HREF = "/artists/featured";

/** The tile picture's width: the menu card's 152px frame. */
const TILE_PICTURE_SIZES = "152px";

/**
 * A tile's picture. The card's link names the artist, so the picture has no alt; the initials
 * show over the hatch when the file fails to load.
 */
function tilePicture(tile: MenuArtistTile, url: string) {
  return (
    <MediaImage
      src={url}
      alt=""
      monogram={marketingArtistInitials(tile.name)}
      placeholderTitle={tile.name}
      sizes={TILE_PICTURE_SIZES}
    />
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
    ...(picture.source === "work" ? { work: tilePicture(tile, picture.url) } : {}),
    ...(picture.source === "portrait" || picture.source === "hero"
      ? { portrait: tilePicture(tile, picture.url) }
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
