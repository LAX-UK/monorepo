"use client";

import { Button, DialogClose } from "@auction/ui/lax";
import { cn } from "@auction/ui/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
  Frame,
  Maximize,
  Minimize,
  Minimize2,
  X,
  ZoomIn,
} from "lucide-react";
import type { FullscreenBinding } from "./use-fullscreen.js";
import { ViewerCaption } from "./viewer-caption.js";
import { VIEWER_COPY, countLabel } from "./viewer-copy.js";
import type { ZoomCapability } from "./viewer-stage.js";
import { ViewerStrip } from "./viewer-strip.js";
import type { ViewerCaption as ViewerCaptionData, ViewerSlide } from "./viewer-types.js";

export type ViewerChromeProps = {
  slides: readonly ViewerSlide[];
  index: number;
  caption: ViewerCaptionData;
  zoomed: boolean;
  zoomCapability: ZoomCapability;
  /** Whether the pictures include a wall slide, and whether it is the one on show. */
  hasWall: boolean;
  onWall: boolean;
  /** Phones hide the chrome with a tap while zoomed; it never hides by itself. */
  hidden: boolean;
  /** Desktop only, and only where the browser allows it; null leaves the button out. */
  fullscreen: FullscreenBinding | null;
  onZoomToggle: () => void;
  onWallToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
};

/** The 44px round chrome buttons: the outline on a page-colour fill, so the edge holds over a photograph. */
const ROUND = "rounded-full bg-lax-canvas";

type ActionsProps = Pick<
  ViewerChromeProps,
  "zoomed" | "zoomCapability" | "hasWall" | "onWall" | "onZoomToggle" | "onWallToggle"
> & { className?: string; fullscreen?: FullscreenBinding | null };

/**
 * Zoom and "See it on a wall", in tab order (Zoom, then the wall pill) and laid out the other way
 * round, so the pill sits to the left of Zoom. Shown top right on a desktop and in a row under
 * the caption on a phone; the chrome renders it in whichever place applies.
 */
function ViewerActions({
  zoomed,
  zoomCapability,
  hasWall,
  onWall,
  onZoomToggle,
  onWallToggle,
  className,
  fullscreen,
}: ActionsProps) {
  const fullSize = zoomCapability === "full-size";
  return (
    <div className={cn("pointer-events-auto flex flex-row-reverse items-center gap-2", className)}>
      {zoomCapability === "none" ? null : (
        <Button
          variant="secondary"
          size="icon-lg"
          className={ROUND}
          aria-label={zoomed ? VIEWER_COPY.fitToScreen : VIEWER_COPY.zoomIn}
          disabled={zoomCapability === "waiting"}
          {...(fullSize ? { disabledReason: VIEWER_COPY.fullSize } : {})}
          onClick={onZoomToggle}
        >
          {zoomed ? <Minimize2 aria-hidden /> : <ZoomIn aria-hidden />}
        </Button>
      )}
      {hasWall ? (
        <Button
          variant="secondary"
          size="lg"
          className={ROUND}
          icon={<Frame aria-hidden />}
          onClick={onWallToggle}
        >
          {onWall ? VIEWER_COPY.backToPicture : VIEWER_COPY.wall}
        </Button>
      ) : null}
      {fullscreen ? (
        <Button
          variant="secondary"
          size="icon-lg"
          className={ROUND}
          aria-label={fullscreen.active ? VIEWER_COPY.exitFullScreen : VIEWER_COPY.fullScreen}
          onClick={fullscreen.toggle}
        >
          {fullscreen.active ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Everything drawn over the stage. DOM order is the tab order the viewer promises: Close, Zoom,
 * the wall pill, Previous, Next, then the strip; the layout puts Close last and furthest right.
 * With one picture there is no count, no arrows and no strip. Nothing here hides on a timer.
 */
export function ViewerChrome({
  slides,
  index,
  caption,
  zoomed,
  zoomCapability,
  hasWall,
  onWall,
  hidden,
  fullscreen,
  onZoomToggle,
  onWallToggle,
  onPrevious,
  onNext,
  onSelect,
}: ViewerChromeProps) {
  const many = slides.length > 1;
  // One caption at a time: a picture's own replaces the work's, it never sits beside it.
  const slide = slides[index];
  const own = slide && slide.kind !== "wall" ? slide.caption : undefined;
  const shown: ViewerCaptionData = own ? { title: own } : caption;
  const actions = { zoomed, zoomCapability, hasWall, onWall, onZoomToggle, onWallToggle };
  const hasActions = zoomCapability !== "none" || hasWall;
  return (
    <div
      data-viewer-chrome=""
      data-hidden={hidden ? "" : undefined}
      className="pointer-events-none absolute inset-0 data-[hidden]:invisible"
    >
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4 md:p-6">
        {many ? (
          <span className="inline-flex h-11 items-center rounded-full bg-[color-mix(in_srgb,var(--lax-canvas)_88%,transparent)] px-3 text-lax-ui font-medium text-lax-muted">
            {countLabel(index, slides.length)}
          </span>
        ) : (
          <span />
        )}
        <div className="flex flex-row-reverse items-start gap-2">
          <DialogClose asChild>
            <Button
              variant="secondary"
              size="icon-lg"
              className={cn(ROUND, "pointer-events-auto")}
              aria-label={VIEWER_COPY.close}
            >
              <X aria-hidden />
            </Button>
          </DialogClose>
          {hasActions || fullscreen ? (
            <ViewerActions {...actions} fullscreen={fullscreen} className="max-md:hidden" />
          ) : null}
        </div>
      </div>

      {many ? (
        <>
          <Button
            variant="secondary"
            size="icon-lg"
            className={cn(
              ROUND,
              "pointer-events-auto absolute top-1/2 left-6 -translate-y-1/2 max-md:hidden",
            )}
            aria-label={VIEWER_COPY.previous}
            onClick={onPrevious}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="icon-lg"
            className={cn(
              ROUND,
              "pointer-events-auto absolute top-1/2 right-6 -translate-y-1/2 max-md:hidden",
            )}
            aria-label={VIEWER_COPY.next}
            onClick={onNext}
          >
            <ChevronRight aria-hidden />
          </Button>
        </>
      ) : null}

      <div
        data-viewer-bottom=""
        className="pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-[color-mix(in_srgb,var(--lax-canvas)_88%,transparent)] pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] md:pb-6"
      >
        <ViewerCaption caption={shown} />
        {hasActions ? <ViewerActions {...actions} className="md:hidden" /> : null}
        {many ? <ViewerStrip slides={slides} index={index} onSelect={onSelect} /> : null}
      </div>
    </div>
  );
}
