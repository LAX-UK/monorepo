import type { ShopMenuTile } from "@/lib/header-menus/shop-menu-tiles";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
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
 * A category tile's picture node and whether it sits on the work mat: a cover fills the frame, a
 * work (the newest edition of a category with no cover) sits whole on the mat, anything else (or
 * a picture the image route cannot resize) is the hatch.
 */
export function shopMenuTilePicture(
  tile: ShopMenuTile,
  options: { resolveImage: ShopMenuImageResolver },
) {
  const { picture, title } = tile;
  const address = picture.kind === "none" ? null : options.resolveImage(picture.url);
  const src = address ? shopTilePictureSrc(address) : null;
  if (src && picture.kind === "work") {
    return { node: <MenuTilePicture fit="work" src={src} />, onMat: true };
  }
  const label = SHOP_MEDIA_LABELS.category;
  return {
    node: src ? (
      <MenuTilePicture fit="cover" src={src} title={title} label={label} />
    ) : (
      <MenuTilePicture fit="none" title={title} label={label} />
    ),
    onMat: false,
  };
}
