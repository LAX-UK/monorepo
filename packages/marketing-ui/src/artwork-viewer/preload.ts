/**
 * Starts loading the viewer's chunk. Call it on pointer enter, on focus and on touch start of a
 * picture or its "View larger" button, so the viewer is ready by the time it is pressed. The
 * module system keeps the first load, so calling it again costs nothing.
 */
export function preloadArtworkViewer(): Promise<typeof import("./artwork-viewer.js")> {
  return import("./artwork-viewer.js");
}
