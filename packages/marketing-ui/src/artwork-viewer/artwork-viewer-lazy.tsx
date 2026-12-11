"use client";

import { Suspense, lazy, useSyncExternalStore } from "react";
import type { ArtworkViewerProps } from "./artwork-viewer.js";
import { isViewerArmed, subscribeViewer } from "./viewer-presence.js";

const ArtworkViewer = lazy(() =>
  import("./artwork-viewer.js").then((module) => ({ default: module.ArtworkViewer })),
);

/**
 * The viewer as a page uses it. It draws nothing, and requests nothing, until a picture is
 * hovered, focused or touched (`preloadArtworkViewer`), so none of it is in the page's start-up
 * script or its first requests. It draws nothing until it opens either, so there is no loading
 * state to show.
 */
export function ArtworkViewerLazy(props: ArtworkViewerProps) {
  const armed = useSyncExternalStore(subscribeViewer, isViewerArmed, () => false);
  if (!armed) return null;
  return (
    <Suspense fallback={null}>
      <ArtworkViewer {...props} />
    </Suspense>
  );
}
