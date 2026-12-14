/**
 * The artwork viewer's public entry, `@auction/marketing-ui/artwork-viewer`. It is a subpath on
 * purpose and is never exported from the package's main index (a test enforces it): the viewer
 * must stay out of every page's start-up script. A page imports `ArtworkViewerLazy`,
 * `useArtworkViewer` and `preloadArtworkViewer`; the viewer itself loads on intent.
 */
export { ArtworkViewerLazy } from "./artwork-viewer-lazy.js";
export type { ArtworkViewerProps } from "./artwork-viewer.js";
export { preloadArtworkViewer } from "./preload.js";
export { useArtworkViewer } from "./use-artwork-viewer.js";
export type { ArtworkViewerBinding } from "./use-artwork-viewer.js";
export type {
  ImageSlide,
  VideoSlide,
  ViewerCaption,
  ViewerSlide,
  WallScale,
  WallSlide,
} from "./viewer-types.js";
