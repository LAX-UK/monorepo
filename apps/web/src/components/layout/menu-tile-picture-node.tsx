import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import { MenuTilePicture } from "@auction/marketing-ui/header/menu-tile-picture";
import { nextImageSrcSet } from "@auction/marketing-ui/media/next-image-src-set";

/** The picture is fetched at 2x the menu tile's 152px frame. */
const TILE_PICTURE_WIDTH = 384;

export type MenuTilePictureSource =
  | { kind: "cover"; src: string; focal: { x: number; y: number } }
  | { kind: "work"; src: string }
  | { kind: "none"; src: null };

/** Where the image route serves the picture from, or null when it cannot resize it. */
export function tilePictureSrc(url: string): string | null {
  const set = nextImageSrcSet(resolveMediaSrc(url), [TILE_PICTURE_WIDTH]);
  return set ? set.replace(/ \d+w$/, "") : null;
}

/**
 * A menu tile's picture node and whether it sits on the work mat: a cover fills the frame at its
 * focal point, a work sits whole on the mat, else the hatch. Server-only, no client code.
 */
export function menuTilePicture(picture: MenuTilePictureSource, title: string) {
  const src = picture.kind === "none" ? null : tilePictureSrc(picture.src);
  if (!src) return { node: <MenuTilePicture fit="none" title={title} />, onMat: false };
  if (picture.kind === "cover") {
    return {
      node: <MenuTilePicture fit="cover" src={src} focal={picture.focal} title={title} />,
      onMat: false,
    };
  }
  return { node: <MenuTilePicture fit="work" src={src} />, onMat: true };
}
