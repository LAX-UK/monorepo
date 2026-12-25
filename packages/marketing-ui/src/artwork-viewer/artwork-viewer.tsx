"use client";

import { FullScreenDialog } from "@auction/ui/lax/full-screen-dialog";
import { cn } from "@auction/ui/lib/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFullscreen } from "./use-fullscreen.js";
import type { SwipeAction, ZoomPanApi } from "./use-zoom-pan.js";
import { ViewerChrome } from "./viewer-chrome.js";
import {
  VIEWER_COPY,
  captionLines,
  changeAnnouncement,
  imageOf,
  viewerName,
} from "./viewer-copy.js";
import { handleViewerKeyDown } from "./viewer-key-handler.js";
import { loopIndex } from "./viewer-keymap.js";
import { reportViewerMounted } from "./viewer-presence.js";
import { type StageEnter, ViewerStage, type ZoomCapability } from "./viewer-stage.js";
import type { ViewerCaption, ViewerSlide } from "./viewer-types.js";

/** The opening transition, exported so it loads with this chunk rather than in the page. */
export { openWithMorph } from "./viewer-morph.js";

export type ArtworkViewerProps = {
  open: boolean;
  index: number;
  slides: readonly ViewerSlide[];
  caption: ViewerCaption;
  onIndexChange: (index: number) => void;
  onOpenChange: (open: boolean) => void;
  /** The page picture the viewer grew from; the opening transition starts at it. */
  morphFrom?: HTMLElement | null | undefined;
  /**
   * The control that opened the viewer. Focus returns to it if the browser has lost the element
   * that had focus; without it, the button or link around `morphFrom` stands in.
   */
  returnFocusTo?: HTMLElement | null | undefined;
  /** The work's name, e.g. "Evening sky over the Thames"; the viewer is named "{label}, images". */
  label: string;
};

/**
 * Where the picture sits between the chrome's top and bottom, by layout: a phone has a taller
 * bottom (caption, the Zoom row, the strip), and one picture needs no strip.
 */
const INSETS = {
  many: "[--viewer-top:68px] [--viewer-bottom:204px] md:[--viewer-top:80px] md:[--viewer-bottom:148px]",
  single:
    "[--viewer-top:68px] [--viewer-bottom:144px] md:[--viewer-top:80px] md:[--viewer-bottom:76px]",
};

/** The control around a page picture: the thing to focus, never the bare `<img>`. */
function focusableAround(element: HTMLElement | null | undefined): HTMLElement | null {
  return element?.closest<HTMLElement>("button, a[href], [tabindex]") ?? null;
}

/**
 * The artwork viewer: the work on the page colour, full screen, with its own zoom and swipe
 * engine. The kit dialog gives it the focus trap, Escape, scroll lock and return focus; this
 * composes the stage, the chrome (count, buttons, caption, strip) and the screen-reader
 * announcements. Pages load it through `ArtworkViewerLazy`, never directly.
 */
export function ArtworkViewer({
  open,
  index,
  slides,
  caption,
  onIndexChange,
  onOpenChange,
  morphFrom,
  returnFocusTo,
  label,
}: ArtworkViewerProps) {
  const count = slides.length;
  const safeIndex = Math.min(Math.max(index, 0), Math.max(count - 1, 0));
  const slide = slides[safeIndex];

  const apiRef = useRef<ZoomPanApi | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [capability, setCapability] = useState<ZoomCapability>("waiting");
  const [chromeHidden, setChromeHidden] = useState(false);
  const [enterFrom, setEnterFrom] = useState<StageEnter>(null);
  const [message, setMessage] = useState("");

  // What was last announced, so a change of picture is not also announced as "Fitted to screen".
  const announced = useRef({ index: safeIndex });
  const shown = useRef(safeIndex);
  shown.current = safeIndex;

  // Tells `open` (see `useArtworkViewer`) that there is a viewer to open.
  useEffect(() => reportViewerMounted(), []);

  useEffect(() => {
    if (!open) return;
    setEnterFrom(null);
    setChromeHidden(false);
    setZoomed(false);
    setMessage("");
    announced.current.index = shown.current;
  }, [open]);

  useEffect(() => {
    if (!open || !slide || announced.current.index === safeIndex) return;
    announced.current.index = safeIndex;
    setMessage(changeAnnouncement(slide, safeIndex, count));
  }, [open, slide, safeIndex, count]);

  const navigate = useCallback(
    (to: number, from: StageEnter) => {
      if (to === shown.current) return;
      setEnterFrom(from);
      onIndexChange(to);
    },
    [onIndexChange],
  );
  const step = useCallback(
    (direction: -1 | 1) =>
      navigate(loopIndex(shown.current, count, direction), direction === 1 ? "next" : "previous"),
    [count, navigate],
  );
  const select = useCallback(
    (to: number) => navigate(to, to > shown.current ? "next" : "previous"),
    [navigate],
  );

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  const fullscreen = useFullscreen(
    useCallback(() => focusRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null, []),
  );

  const handleZoomedChange = useCallback((next: boolean) => {
    setZoomed(next);
    if (!next) setChromeHidden(false);
    // A change of picture resets the zoom; the picture's own announcement covers it.
    if (announced.current.index !== shown.current) return;
    setMessage(next ? VIEWER_COPY.zoomedAnnouncement : VIEWER_COPY.fittedAnnouncement);
  }, []);

  const handleSwipe = useCallback(
    (action: SwipeAction) => {
      if (action === "close") close();
      else if (count > 1) step(action === "next" ? 1 : -1);
    },
    [close, count, step],
  );

  const handleSingleTap = useCallback(
    ({ onPicture }: { onPicture: boolean }) => {
      if (apiRef.current?.isZoomed()) setChromeHidden((hidden) => !hidden);
      else if (!onPicture) close();
    },
    [close],
  );

  const wallIndex = slides.findIndex((s) => s.kind === "wall");
  const lastPicture = useRef(0);
  useEffect(() => {
    if (slide && slide.kind !== "wall") lastPicture.current = safeIndex;
  }, [slide, safeIndex]);
  const toggleWall = useCallback(() => {
    if (slide?.kind === "wall") select(lastPicture.current);
    else if (wallIndex >= 0) select(wallIndex);
  }, [select, slide, wallIndex]);

  if (!slide) return null;
  const { work } = captionLines(caption);

  return (
    <FullScreenDialog
      open={open}
      onOpenChange={onOpenChange}
      title={viewerName(label)}
      description={work}
      initialFocusRef={focusRef}
      returnFocusFallback={() => returnFocusTo ?? focusableAround(morphFrom)}
    >
      <div
        data-viewer=""
        data-single={count < 2 ? "" : undefined}
        className={cn("relative size-full", count < 2 ? INSETS.single : INSETS.many)}
        onKeyDown={(event) =>
          handleViewerKeyDown(event, {
            count,
            api: apiRef.current,
            previous: () => step(-1),
            next: () => step(1),
            first: () => select(0),
            last: () => select(count - 1),
          })
        }
      >
        <ViewerStage
          slide={slide}
          index={safeIndex}
          enterFrom={enterFrom}
          regionLabel={count > 1 ? imageOf(safeIndex, count) : label}
          apiRef={apiRef}
          focusRef={focusRef}
          onZoomedChange={handleZoomedChange}
          onCapabilityChange={setCapability}
          onSwipe={handleSwipe}
          onSingleTap={handleSingleTap}
          onEmptyClick={close}
        />
        <ViewerChrome
          slides={slides}
          index={safeIndex}
          caption={caption}
          zoomed={zoomed}
          zoomCapability={capability}
          hasWall={wallIndex >= 0}
          onWall={slide.kind === "wall"}
          hidden={chromeHidden}
          fullscreen={fullscreen.supported ? fullscreen : null}
          onZoomToggle={() => apiRef.current?.toggle()}
          onWallToggle={toggleWall}
          onPrevious={() => step(-1)}
          onNext={() => step(1)}
          onSelect={select}
        />
        <output aria-live="polite" aria-atomic="true" className="sr-only">
          {message}
        </output>
      </div>
    </FullScreenDialog>
  );
}
