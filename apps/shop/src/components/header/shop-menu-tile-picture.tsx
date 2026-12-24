import type { ShopMenuTile } from "@/lib/header-menus/shop-menu-tiles";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
import { marketingArtistInitials } from "@auction/marketing-ui/marketing-artist-initials";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";

/** Turns a catalogue picture address into one this site can serve (seed paths are rebased). */
export type ShopMenuImageResolver = (url: string) => string | null;

/** The picture is fetched at 2x the menu tile's 152px frame. */
const TILE_PICTURE_WIDTH = 384;

/** Where the image route serves the picture from, or null when it cannot resize it. */
export function shopTilePictureSrc(url: string): string | null {
  const set = nextImageSrcSet(url, [TILE_PICTURE_WIDTH]);
  return set ? set.replace(/ \d+w$/, "") : null;
}

/**
 * A tile's picture node and whether it sits on the work mat: a cover fills the frame, a work sits
 * whole on the mat, anything else (or a picture the image route cannot resize) is the hatch.
 * `person` gives the hatch initials, as the artist card does.
 */
export function shopMenuTilePicture(
  tile: ShopMenuTile,
  options: { person: boolean; resolveImage: ShopMenuImageResolver },
) {
  const { picture, title } = tile;
  const address = picture.kind === "none" ? null : options.resolveImage(picture.url);
  const src = address ? shopTilePictureSrc(address) : null;
  if (src && picture.kind === "work") {
    return { node: <MenuTilePicture fit="work" src={src} />, onMat: true };
  }
  const placeholder = options.person
    ? { monogram: marketingArtistInitials(title) }
    : { label: SHOP_MEDIA_LABELS.category };
  return {
    node: src ? (
      <MenuTilePicture fit="cover" src={src} title={title} {...placeholder} />
    ) : (
      <MenuTilePicture fit="none" title={title} {...placeholder} />
    ),
    onMat: false,
  };
}
