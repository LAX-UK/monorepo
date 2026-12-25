import { Button } from "@auction/ui/components/button";
import { useCallback, useMemo, useState } from "react";
import { vi } from "vitest";

/**
 * A stand-in for `@auction/marketing-ui/artwork-viewer` in page tests, which check how a page
 * wires the viewer (what it opens, at which picture, with which slides), not the viewer itself.
 * Use it as `vi.mock("@auction/marketing-ui/artwork-viewer", () => artworkViewerStub())`; the
 * real viewer has its own tests in the kit.
 */

type StubProps = {
  open: boolean;
  index: number;
  slides: readonly { kind: string; src: string; alt?: string; zoomSrc?: string }[];
  caption: Record<string, string>;
  label: string;
  onIndexChange: (index: number) => void;
  onOpenChange: (open: boolean) => void;
};

/** Every call to `preloadArtworkViewer`, for tests of "loads on intent". */
export const preloadArtworkViewer = vi.fn(() => Promise.resolve());

/** The picture each `open` call was given to grow from. */
export const openedFrom: (HTMLElement | null | undefined)[] = [];

export function artworkViewerStub() {
  function useArtworkViewer() {
    const [state, setState] = useState({ open: false, index: 0 });
    const open = useCallback((at: number, from?: HTMLElement | null) => {
      openedFrom.push(from);
      setState({ open: true, index: at });
    }, []);
    const onIndexChange = useCallback((index: number) => setState((p) => ({ ...p, index })), []);
    const onOpenChange = useCallback(
      (next: boolean) => setState((p) => ({ ...p, open: next })),
      [],
    );
    const viewerProps = useMemo(
      () => ({ ...state, onIndexChange, onOpenChange, morphFrom: null, returnFocusTo: null }),
      [state, onIndexChange, onOpenChange],
    );
    return { open, viewerProps };
  }

  // Always rendered, like the real viewer once armed, so a closed viewer is still observable.
  function ArtworkViewerLazy(props: StubProps) {
    return (
      <div
        data-testid="artwork-viewer"
        data-open={String(props.open)}
        data-index={props.index}
        data-label={props.label}
        data-caption={JSON.stringify(props.caption)}
        data-slides={JSON.stringify(props.slides)}
      >
        <Button type="button" onClick={() => props.onIndexChange(props.slides.length - 1)}>
          Go to last picture
        </Button>
        <Button type="button" onClick={() => props.onOpenChange(false)}>
          Close viewer
        </Button>
      </div>
    );
  }

  return { ArtworkViewerLazy, useArtworkViewer, preloadArtworkViewer };
}
