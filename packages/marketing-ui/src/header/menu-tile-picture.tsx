import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";

export type MenuTilePictureProps = {
  /**
   * How the picture sits in the frame. `cover` fills it (a portrait, a sale or show cover);
   * `work` shows a work whole on the work mat; `none` draws the hatched placeholder alone.
   */
  fit: "cover" | "work" | "none";
  /**
   * The picture's address, already sized for the 152px frame (the caller asks the image route for
   * 2x). Ignored when `fit` is `none`; a null address draws the placeholder.
   */
  src?: string | null;
  /** A cover's focal point (0 to 1 on each axis), kept in view when the crop is tight. */
  focal?: { x: number; y: number } | undefined;
  /** Initials for a person with no picture; they replace the label. */
  monogram?: string | undefined;
  /** The placeholder's standard label from `PLACEHOLDER_LABELS` (frames this wide show it). */
  label?: string | undefined;
  /** Names the thing for assistive tech when the placeholder has no label or initials. */
  title?: string | undefined;
};

function focalPercent(value: number): number {
  return Math.round(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0.5)) * 1000) / 10;
}

/**
 * The picture of a menu tile, with no client code. It is a CSS background rather than an `<img>`:
 * a background that fails to load paints nothing, where a failed `<img>` shows the browser's
 * broken-image icon. A `cover` picture sits over the hatched placeholder, so the hatch (with its
 * initials or label) shows while it arrives and if it fails; a `work` sits on the mat on its own
 * (the card draws the mat), so the mat stays bare if it fails. The panel's contents mount only
 * while it is open and the extra tiles are `display: none`, so a picture is fetched only when its
 * tile is shown: nothing is requested for a closed menu. The tile's link names the item, so the
 * picture is hidden from assistive tech.
 *
 * Returns the frame's contents; the card supplies the frame and the mat.
 */
export function MenuTilePicture({ fit, src, focal, monogram, label, title }: MenuTilePictureProps) {
  const placeholder = <MediaPlaceholder fill monogram={monogram} label={label} title={title} />;
  if (fit === "none" || !src) return placeholder;
  const picture = (
    <span
      aria-hidden
      data-tile-picture={fit === "work" ? "contain" : "cover"}
      className={`absolute inset-0 bg-center bg-no-repeat ${fit === "work" ? "bg-contain" : "bg-cover"}`}
      style={{
        backgroundImage: `url("${src}")`,
        ...(fit === "cover" && focal
          ? { backgroundPosition: `${focalPercent(focal.x)}% ${focalPercent(focal.y)}%` }
          : {}),
      }}
    />
  );
  if (fit === "work") return picture;
  return (
    <>
      {placeholder}
      {picture}
    </>
  );
}
