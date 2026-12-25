"use client";

import { type ArtworkViewerBinding, useArtworkViewer } from "@auction/marketing-ui/artwork-viewer";
import { useMemo } from "react";

/**
 * The viewer's open state, with the page told every time the viewer moves to another picture, so
 * closing leaves the page on the last picture viewed. Opening at an index is the page's own call
 * (`open(at, from)`), so the index follows the page the other way.
 */
export function usePageViewer(onIndexChange: (index: number) => void): ArtworkViewerBinding {
  const { open, viewerProps } = useArtworkViewer();
  const { onIndexChange: moveViewer } = viewerProps;
  const props = useMemo(
    () => ({
      ...viewerProps,
      onIndexChange: (index: number) => {
        moveViewer(index);
        onIndexChange(index);
      },
    }),
    [viewerProps, moveViewer, onIndexChange],
  );
  return { open, viewerProps: props };
}
