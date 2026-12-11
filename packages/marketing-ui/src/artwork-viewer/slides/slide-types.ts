import type { ComponentType } from "react";
import type { ViewerSlide, ViewerSlideKind } from "../viewer-types.js";
import type { Size } from "../zoom-math.js";

export type SlideStatus = "loading" | "ready" | "failed";

/** What the stage hands a slide to draw inside the zoom layer. */
export type SlideContentProps<S extends ViewerSlide> = {
  slide: S;
  /** True once the picture is zoomed past fitted: the time to swap in the original file. */
  zoomed: boolean;
  /** The picture's own pixel size, once known. */
  onNaturalSize: (size: Size) => void;
  /** The original file's width, once known; sets how far the picture zooms. */
  onOriginalWidth: (width: number) => void;
  onStatusChange: (status: SlideStatus) => void;
};

export type SlideThumbProps<S extends ViewerSlide> = { slide: S };

/** One slide kind: how it draws, whether it zooms, and what its strip thumbnail shows. */
export type SlideDefinition<S extends ViewerSlide> = {
  /** Whether the Zoom button, pinch and double-tap apply. */
  zoomable: boolean;
  /** The picture's own shape when the slide already knows it. */
  naturalSize: (slide: S) => Size | null;
  /**
   * True when a larger file replaces the picture once zoomed. Its width is not known until it
   * loads, so until then the slide's own size says nothing about how far it zooms.
   */
  hasLargerOriginal: (slide: S) => boolean;
  /** The picture the zoom map shows, or null when the slide has none (it does not zoom). */
  previewSrc: (slide: S) => string | null;
  Content: ComponentType<SlideContentProps<S>>;
  Thumb: ComponentType<SlideThumbProps<S>>;
};

export type SlideRegistry = {
  [K in ViewerSlideKind]: SlideDefinition<Extract<ViewerSlide, { kind: K }>>;
};
