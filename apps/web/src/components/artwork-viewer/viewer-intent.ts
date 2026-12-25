import { preloadArtworkViewer } from "@auction/marketing-ui/artwork-viewer";

function warmViewer(): void {
  void preloadArtworkViewer();
}

/**
 * Spread onto a picture, its "View larger" button or the area around them: the viewer's chunk
 * starts loading when a pointer enters, focus arrives or a finger first touches, and never
 * before, so it is not in any page's start-up script.
 */
export const viewerIntent = {
  onPointerEnter: warmViewer,
  onFocus: warmViewer,
  onTouchStart: warmViewer,
} as const;
