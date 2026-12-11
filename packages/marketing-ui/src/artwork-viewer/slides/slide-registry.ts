import type { ViewerSlide } from "../viewer-types.js";
import { ImageSlideContent, ImageSlideThumb } from "./image-slide.js";
import type { SlideDefinition, SlideRegistry } from "./slide-types.js";
import { VideoSlideContent, VideoSlideThumb } from "./video-slide.js";
import { WallSlideContent, WallSlideThumb } from "./wall-slide.js";

/**
 * Every slide kind and how it draws. A new kind is one entry here and one member of
 * `ViewerSlide`; the stage, strip and chrome read the entry, never the kind.
 */
export const SLIDE_REGISTRY: SlideRegistry = {
  image: {
    zoomable: true,
    naturalSize: (slide) =>
      slide.width && slide.height ? { width: slide.width, height: slide.height } : null,
    hasLargerOriginal: (slide) => Boolean(slide.zoomSrc),
    previewSrc: (slide) => slide.src,
    Content: ImageSlideContent,
    Thumb: ImageSlideThumb,
  },
  video: {
    zoomable: false,
    naturalSize: () => null,
    hasLargerOriginal: () => false,
    previewSrc: () => null,
    Content: VideoSlideContent,
    Thumb: VideoSlideThumb,
  },
  wall: {
    zoomable: false,
    naturalSize: () => null,
    hasLargerOriginal: () => false,
    previewSrc: () => null,
    Content: WallSlideContent,
    Thumb: WallSlideThumb,
  },
};

/**
 * The entry for a slide, typed for that slide's kind. The registry is keyed by kind, so the
 * lookup is sound; TypeScript cannot follow a runtime key from a union to its own member.
 */
export function slideDefinition<S extends ViewerSlide>(slide: S): SlideDefinition<S> {
  return SLIDE_REGISTRY[slide.kind] as unknown as SlideDefinition<S>;
}
