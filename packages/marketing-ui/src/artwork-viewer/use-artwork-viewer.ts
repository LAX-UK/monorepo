"use client";

import { useCallback, useMemo, useState } from "react";
import type { ArtworkViewerProps } from "./artwork-viewer.js";
import { preloadArtworkViewer } from "./preload.js";
import { openWithMorph } from "./viewer-morph.js";

type ViewerState = { open: boolean; index: number; from: HTMLElement | null };

export type ArtworkViewerBinding = {
  /** Opens at picture `at`, growing from `from` (the page picture pressed) when it can. */
  open: (at: number, from?: HTMLElement | null) => void;
  /** Spread onto the viewer, with the page's `slides`, `caption` and `label`. */
  viewerProps: Pick<
    ArtworkViewerProps,
    "open" | "index" | "onIndexChange" | "onOpenChange" | "morphFrom"
  >;
};

/**
 * The page's side of the viewer: which picture is open, and the call that opens it. It holds
 * only state and the morph, so it is safe in a page's own code; the viewer itself stays in its
 * lazy chunk. `open` waits for that chunk (usually already there, from `preloadArtworkViewer`)
 * so the morph starts with the viewer ready to draw.
 */
export function useArtworkViewer(): ArtworkViewerBinding {
  const [state, setState] = useState<ViewerState>({ open: false, index: 0, from: null });

  const open = useCallback((at: number, from?: HTMLElement | null) => {
    void preloadArtworkViewer().then(() => {
      openWithMorph(from, () => setState({ open: true, index: at, from: from ?? null }));
    });
  }, []);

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
    }),
    [state, onIndexChange, onOpenChange],
  );
  return { open, viewerProps };
}
