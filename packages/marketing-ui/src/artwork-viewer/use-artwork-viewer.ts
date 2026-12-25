"use client";

import { useCallback, useMemo, useState } from "react";
import type { ArtworkViewerProps } from "./artwork-viewer.js";
import { preloadArtworkViewer } from "./preload.js";
import { whenViewerMounted } from "./viewer-presence.js";

type ViewerState = {
  open: boolean;
  index: number;
  from: HTMLElement | null;
  opener: HTMLElement | null;
};

export type ArtworkViewerBinding = {
  /**
   * Opens at picture `at`, growing from `from` (the page picture pressed) when it can. Focus
   * returns to `returnFocusTo` on close, which is the page's own control (the button around the
   * picture); left out, it is whatever had focus when this was called.
   */
  open: (at: number, from?: HTMLElement | null, returnFocusTo?: HTMLElement | null) => void;
  /** Spread onto the viewer, with the page's `slides`, `caption` and `label`. */
  viewerProps: Pick<
    ArtworkViewerProps,
    "open" | "index" | "onIndexChange" | "onOpenChange" | "morphFrom" | "returnFocusTo"
  >;
};

/**
 * The page's side of the viewer: which picture is open, and the call that opens it. It holds
 * only state, so it is safe in a page's own code (the morph loads with the viewer's chunk); the viewer itself stays in its
 * lazy chunk. `open` loads that chunk if it is not already there (`preloadArtworkViewer` on hover,
 * focus or touch does it ahead of time) and waits for the viewer to be on the page, so the morph
 * starts with the viewer ready to draw.
 */
export function useArtworkViewer(): ArtworkViewerBinding {
  const [state, setState] = useState<ViewerState>({
    open: false,
    index: 0,
    from: null,
    opener: null,
  });

  const open = useCallback(
    (at: number, from?: HTMLElement | null, returnFocusTo?: HTMLElement | null) => {
      const active = document.activeElement;
      const opener = returnFocusTo ?? (active instanceof HTMLElement ? active : null);
      void preloadArtworkViewer().then(async (viewer) => {
        await whenViewerMounted();
        // The morph ships with the viewer's chunk, so the page's own code carries none of it.
        viewer.openWithMorph(from, () =>
          setState({ open: true, index: at, from: from ?? null, opener }),
        );
      });
    },
    [],
  );

  const onIndexChange = useCallback(
    (index: number) => setState((prev) => ({ ...prev, index })),
    [],
  );
  const onOpenChange = useCallback(
    (next: boolean) => setState((prev) => ({ ...prev, open: next })),
    [],
  );

  const viewerProps = useMemo(
    () => ({
      open: state.open,
      index: state.index,
      onIndexChange,
      onOpenChange,
      morphFrom: state.from,
      returnFocusTo: state.opener,
    }),
    [state, onIndexChange, onOpenChange],
  );
  return { open, viewerProps };
}
