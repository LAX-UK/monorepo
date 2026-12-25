/**
 * The pictures the artwork viewer shows, and the caption under them. Plain data: the page builds
 * the slides, the viewer draws each kind through its registry entry (`slide-registry.tsx`).
 */

/**
 * The size of a work on a wall, in centimetres. The wall scene itself arrives with its own
 * change; until then the slide draws a placeholder and only this shape is fixed.
 */
export type WallScale = {
  heightCm: number;
  widthCm: number;
  /** True when the size includes a frame. */
  framed?: boolean;
};

export type ImageSlide = {
  kind: "image";
  /** The picture the page already shows, fitted to the screen. */
  src: string;
  /** The original file; swapped in once the picture is zoomed past its fitted size. */
  zoomSrc?: string;
  /**
   * A small copy for the strip of thumbnails. Without it the strip draws `src`, so a page with
   * many pictures should pass one: every thumbnail is requested as soon as the viewer opens.
   */
  thumbSrc?: string;
  /** Read to screen readers on every change. Empty only for a decorative picture. */
  alt: string;
  /** The picture's own pixels; lets the stage lay out before the file arrives. */
  width?: number;
  height?: number;
  /** A tiny preview shown, blurred, while the picture loads. */
  blurDataURL?: string;
  /** The picture's main colour, shown while it loads when there is no preview. */
  plate?: string;
  /** This picture's own caption; while it is on show it replaces the viewer's caption. */
  caption?: string;
};

export type VideoSlide = {
  kind: "video";
  src: string;
  poster?: string;
  /** This clip's own caption; while it is on show it replaces the viewer's caption. */
  caption?: string;
};

/**
 * The "See it on a wall" slide. Until the wall scene is built it draws a placeholder that says
 * the view is on its way, so no product passes one yet; it is for the viewer's own tests.
 */
export type WallSlide = {
  kind: "wall";
  scale: WallScale;
  imageSrc: string | null;
};

export type ViewerSlide = ImageSlide | VideoSlide | WallSlide;

export type ViewerSlideKind = ViewerSlide["kind"];

export type ViewerCaption = {
  title: string;
  artist?: string;
  year?: string;
  medium?: string;
  size?: string;
};
