"use client";

import { type RefCallback, useCallback, useRef } from "react";
import { type Size, type ViewState, visibleFractions } from "./zoom-math.js";

/** The longest side of the map, in pixels. */
const MAP_SIDE = 96;

export type ViewerMapBinding = {
  /** Give to the engine's `onViewChange`: moves the outline without rendering. */
  follow: (view: ViewState, box: Size) => void;
  /** Spread onto `<ViewerMap>`. */
  outlineRef: RefCallback<HTMLElement>;
};

/**
 * Keeps the map's outline on the part of the picture in view. The outline is moved by writing its
 * style, never by rendering, so it follows a drag frame by frame at no cost.
 */
export function useViewerMap(fit: Size): ViewerMapBinding {
  const outline = useRef<HTMLElement | null>(null);
  const latest = useRef<{ view: ViewState; box: Size } | null>(null);
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const paint = useCallback(() => {
    const node = outline.current;
    const state = latest.current;
    if (!node || !state) return;
    const part = visibleFractions(state.view, fitRef.current, state.box);
    node.style.left = `${part.left * 100}%`;
    node.style.top = `${part.top * 100}%`;
    node.style.width = `${part.width * 100}%`;
    node.style.height = `${part.height * 100}%`;
  }, []);

  const follow = useCallback(
    (view: ViewState, box: Size) => {
      latest.current = { view, box };
      paint();
    },
    [paint],
  );
  const outlineRef = useCallback<RefCallback<HTMLElement>>(
    (node) => {
      outline.current = node;
      paint();
    },
    [paint],
  );
  return { follow, outlineRef };
}

export type ViewerMapProps = {
  src: string;
  fit: Size;
  outlineRef: RefCallback<HTMLElement>;
};

/**
 * A small picture of the whole work with an outline of the part in view, shown while zoomed so
 * you know where you are. It is for the eye only: it takes no pointer and screen readers skip it
 * (the live region and the arrow keys already say how to look around).
 */
export function ViewerMap({ src, fit, outlineRef }: ViewerMapProps) {
  if (fit.width <= 0 || fit.height <= 0) return null;
  const ratio = Math.min(MAP_SIDE / fit.width, MAP_SIDE / fit.height);
  return (
    <div
      aria-hidden="true"
      data-viewer-map=""
      className="pointer-events-none absolute right-4 bottom-[calc(var(--viewer-bottom)+0.75rem)] rounded-lax-control bg-lax-canvas p-1 shadow-lax-md md:right-6"
    >
      <div
        className="relative overflow-hidden rounded-[calc(var(--radius-lax-control)-4px)]"
        style={{ width: fit.width * ratio, height: fit.height * ratio }}
      >
        <img
          src={src}
          // alt: zoom map is aria-hidden and repeats the picture on screen
          alt=""
          className="size-full object-cover"
          draggable={false}
        />
        <div
          ref={outlineRef}
          data-viewer-map-outline=""
          className="absolute border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.55)]"
        />
      </div>
    </div>
  );
}
