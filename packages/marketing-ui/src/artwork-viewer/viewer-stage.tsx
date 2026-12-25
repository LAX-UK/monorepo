"use client";

import { type MutableRefObject, type RefObject, useCallback, useEffect, useState } from "react";
import { slideDefinition } from "./slides/slide-registry.js";
import type { SlideStatus } from "./slides/slide-types.js";
import { type SwipeAction, type ZoomPanApi, useZoomPan } from "./use-zoom-pan.js";
import { ViewerMap, useViewerMap } from "./viewer-map.js";
import type { ViewerSlide } from "./viewer-types.js";
import { type Size, fitWithin, maxScale } from "./zoom-math.js";

/** Whether the Zoom control applies to what is on show. */
export type ZoomCapability = "none" | "waiting" | "full-size" | "available";

export type StageEnter = "next" | "previous" | null;

export type ViewerStageProps = {
  slide: ViewerSlide;
  /** The slide's place in the list; a new one starts fitted and plays its entrance. */
  index: number;
  /** Where the slide came from, for its entrance; null when it opened with the viewer. */
  enterFrom: StageEnter;
  regionLabel: string;
  /** Receives the engine's commands, for the chrome and the keyboard. */
  apiRef: MutableRefObject<ZoomPanApi | null>;
  /** Receives the stage element, which is where focus first lands. */
  focusRef: RefObject<HTMLElement | null>;
  onZoomedChange: (zoomed: boolean) => void;
  onCapabilityChange: (capability: ZoomCapability) => void;
  onSwipe: (action: SwipeAction) => void;
  onSingleTap: (tap: { onPicture: boolean }) => void;
  onEmptyClick: () => void;
};

/** The size of an element, kept current as it resizes. */
function useElementSize(): [Size, (node: HTMLElement | null) => void] {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!node) return;
    const read = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [size, setNode];
}

/**
 * The surface the picture lives on: a labelled region that the engine turns pointer movement on
 * into zoom, pan and swipes. The picture sits in a box between the chrome's top and bottom, on one
 * transformed layer; the box clips (nothing focusable sits inside it, so no focus outline is cut off), so a zoomed picture stays between the chrome and the caption and strip and never runs under them. What it shows is its slide kind's own `Content`.
 */
export function ViewerStage({
  slide,
  index,
  enterFrom,
  regionLabel,
  apiRef,
  focusRef,
  onZoomedChange,
  onCapabilityChange,
  onSwipe,
  onSingleTap,
  onEmptyClick,
}: ViewerStageProps) {
  const definition = slideDefinition(slide);
  const [boxSize, measureBox] = useElementSize();
  const [reported, setReported] = useState<{ index: number; size: Size } | null>(null);
  const [original, setOriginal] = useState<{ index: number; width: number } | null>(null);
  const [status, setStatus] = useState<{ index: number; value: SlideStatus } | null>(null);
  const [zoomed, setZoomed] = useState(false);

  // Stable, and silent when nothing changed, so a slide may report from an effect.
  const reportSize = useCallback(
    (size: Size) =>
      setReported((prev) =>
        prev?.index === index && prev.size.width === size.width && prev.size.height === size.height
          ? prev
          : { index, size },
      ),
    [index],
  );
  const reportOriginalWidth = useCallback(
    (width: number) =>
      setOriginal((prev) =>
        prev?.index === index && prev.width === width ? prev : { index, width },
      ),
    [index],
  );
  const reportStatus = useCallback(
    (value: SlideStatus) =>
      setStatus((prev) =>
        prev?.index === index && prev.value === value ? prev : { index, value },
      ),
    [index],
  );

  const natural =
    definition.naturalSize(slide) ?? (reported?.index === index ? reported.size : null);
  const fit = natural ? fitWithin(boxSize, natural) : boxSize;
  const originalWidth = original?.index === index ? original.width : undefined;
  // With a larger original to come, the slide's own size says nothing about the cap: 3x until the
  // original reports its width.
  const cap = maxScale(
    fit.width,
    originalWidth ?? (definition.hasLargerOriginal(slide) ? undefined : natural?.width),
  );
  const state = status?.index === index ? status.value : "loading";
  const ready = state === "ready";

  // A picture that failed has nothing to zoom, so the control goes rather than staying dead.
  const capability: ZoomCapability =
    !definition.zoomable || state === "failed"
      ? "none"
      : !ready
        ? "waiting"
        : cap <= 1.001
          ? "full-size"
          : "available";
  useEffect(() => onCapabilityChange(capability), [capability, onCapabilityChange]);

  const handleZoomed = useCallback(
    (next: boolean) => {
      setZoomed(next);
      onZoomedChange(next);
    },
    [onZoomedChange],
  );

  const map = useViewerMap(fit);
  const mapSrc = zoomed ? definition.previewSrc(slide) : null;

  const engine = useZoomPan({
    zoomable: definition.zoomable && ready,
    fit,
    cap,
    resetKey: index,
    onZoomedChange: handleZoomed,
    onViewChange: map.follow,
    onSwipe,
    onSingleTap,
    onEmptyClick,
  });
  apiRef.current = engine.api;

  const setStageNode = useCallback(
    (node: HTMLElement | null) => {
      engine.stageRef(node);
      focusRef.current = node;
    },
    [engine.stageRef, focusRef],
  );

  const { boxRef } = engine;
  const setBoxNode = useCallback(
    (node: HTMLElement | null) => {
      boxRef(node);
      measureBox(node);
    },
    [boxRef, measureBox],
  );

  const Content = definition.Content;
  return (
    <section
      ref={setStageNode}
      aria-label={regionLabel}
      tabIndex={-1}
      data-viewer-stage=""
      data-zoomed={zoomed ? "" : undefined}
      className="relative size-full touch-none select-none overflow-hidden outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lax-focus"
      {...engine.handlers}
    >
      <div
        ref={setBoxNode}
        data-viewer-box=""
        className="absolute inset-x-0 top-[var(--viewer-top)] bottom-[var(--viewer-bottom)] flex items-center justify-center overflow-hidden"
      >
        <div
          ref={engine.layerRef}
          data-viewer-layer=""
          data-viewer-stage-image=""
          className="relative will-change-transform"
          style={{ width: fit.width, height: fit.height }}
        >
          <div key={index} data-viewer-enter={enterFrom ?? undefined} className="absolute inset-0">
            <Content
              slide={slide}
              zoomed={zoomed}
              onNaturalSize={reportSize}
              onOriginalWidth={reportOriginalWidth}
              onStatusChange={reportStatus}
            />
          </div>
        </div>
      </div>
      {mapSrc ? <ViewerMap src={mapSrc} fit={fit} outlineRef={map.outlineRef} /> : null}
    </section>
  );
}
