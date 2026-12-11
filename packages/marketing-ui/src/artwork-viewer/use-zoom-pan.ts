"use client";

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefCallback,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  DOUBLE_TAP_MS,
  type DragSummary,
  type TapRecord,
  classifySwipe,
  dragAxis,
  isDoubleTap,
  isTap,
} from "./gesture-rules.js";
import {
  ARROW_PAN_FRACTION,
  FIT_VIEW,
  MIN_PINCH_SCALE,
  type Point,
  type Size,
  type ViewState,
  type ViewerLayout,
  clampView,
  distance,
  isZoomed,
  midpoint,
  panBy,
  stepScale,
  toStagePoint,
  toggleScale,
  zoomAt,
} from "./zoom-math.js";

/** The one layer transition: the viewer's enter token, so reduced motion (0ms) makes it a jump. */
const EASE = "transform var(--lax-motion-enter) var(--lax-ease-out)";
/** A swipe's picture follows the finger at this fraction of the movement. */
const FOLLOW = 0.85;
/** Wheel pinch (ctrl + wheel) sensitivity: scale change per wheel unit. */
const WHEEL_ZOOM_RATE = 0.01;

export type SwipeAction = "previous" | "next" | "close";

export type ZoomPanOptions = {
  /** False for slides that do not zoom (a video, the wall): swipes still work. */
  zoomable: boolean;
  /** The picture fitted into its box, in pixels. */
  fit: Size;
  /** The most the picture zooms (see `maxScale`). */
  cap: number;
  /** Changes with the picture on show; the view starts fitted again. */
  resetKey: string | number;
  onZoomedChange: (zoomed: boolean) => void;
  /** Called with every change of the view, outside React, for a map that follows it. */
  onViewChange?: (view: ViewState, box: Size) => void;
  onSwipe: (action: SwipeAction) => void;
  /** One tap that was not the first of a double-tap (touch and pen only). */
  onSingleTap: (tap: { onPicture: boolean }) => void;
  /** A mouse click on the page colour around the picture, while fitted. */
  onEmptyClick: () => void;
};

type Pointer = { id: number; x: number; y: number; type: string };

type Gesture =
  | {
      kind: "drag";
      origin: Point;
      startView: ViewState;
      startTime: number;
      pointerType: string;
      moved: boolean;
      axis: "x" | "y" | null;
    }
  | { kind: "pinch"; startDistance: number; startMid: Point; startView: ViewState };

export type ZoomPanApi = {
  /** Zooms in, or back to fitted, as a double-tap does. `focal` is a client point; default the picture's centre. */
  toggle: (focalClient?: Point) => void;
  /** One step of + (`1`) or - (`-1`). */
  step: (direction: 1 | -1) => void;
  fit: () => void;
  /** A tenth of the view along each axis, in the direction the view moves. */
  pan: (x: -1 | 0 | 1, y: -1 | 0 | 1) => void;
  isZoomed: () => boolean;
};

export type ZoomPanBinding = {
  stageRef: RefCallback<HTMLElement>;
  boxRef: RefCallback<HTMLElement>;
  layerRef: RefCallback<HTMLElement>;
  handlers: {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
    onClick: (event: ReactMouseEvent<HTMLElement>) => void;
    onDoubleClick: (event: ReactMouseEvent<HTMLElement>) => void;
  };
  api: ZoomPanApi;
};

/** What a click or tap is on when it is not on the page colour: a picture, a state card or a control. */
const NOT_EMPTY = "[data-viewer-picture], [data-viewer-state], video, button";
/** What takes its own pointer events, so the stage leaves them alone. */
const OWN_POINTER = "video, button";

function fromTarget(event: { target: EventTarget | null }, selector: string): boolean {
  return event.target instanceof Element && event.target.closest(selector) !== null;
}

/**
 * The viewer's zoom and swipe engine: pointer events and one CSS transform on one layer, with the
 * arithmetic in `zoom-math.ts` and the gesture rules in `gesture-rules.ts`. React never renders
 * per frame; the transform is written straight to the layer. Pinch zooms at the fingers'
 * midpoint, a double-tap or double-click at the tapped point, ctrl + wheel at the cursor; a drag
 * pans a zoomed picture, and on a fitted one a touch swipe changes the picture or closes.
 */
export function useZoomPan(options: ZoomPanOptions): ZoomPanBinding {
  const stage = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLElement | null>(null);
  const layer = useRef<HTMLElement | null>(null);
  const view = useRef<ViewState>(FIT_VIEW);
  const pointers = useRef(new Map<number, Pointer>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<TapRecord | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerType = useRef("mouse");
  /** A drag ended on this press, so the click that follows it is not a click on the page. */
  const swallowClick = useRef(false);
  /**
   * Whether the press began on a picture, a state card or a control, read when it began: the
   * stage holds the pointer from then on, so later events all name the stage as their target.
   */
  const pressedOnContent = useRef(false);
  const zoomedRef = useRef(false);
  const opts = useRef(options);
  opts.current = options;

  const readLayout = useCallback((): ViewerLayout | null => {
    const stageEl = stage.current;
    const boxEl = box.current;
    if (!stageEl || !boxEl) return null;
    const s = stageEl.getBoundingClientRect();
    const b = boxEl.getBoundingClientRect();
    return {
      box: { width: b.width, height: b.height },
      rest: {
        x: b.left + b.width / 2 - (s.left + s.width / 2),
        y: b.top + b.height / 2 - (s.top + s.height / 2),
      },
      fit: opts.current.fit,
    };
  }, []);

  const apply = useCallback((next: ViewState, animate: boolean) => {
    view.current = next;
    const el = layer.current;
    if (el) {
      el.style.transition = animate ? EASE : "none";
      el.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
    }
    const zoomed = isZoomed(next.scale);
    if (zoomed !== zoomedRef.current) {
      zoomedRef.current = zoomed;
      opts.current.onZoomedChange(zoomed);
    }
    const boxEl = box.current;
    if (boxEl && opts.current.onViewChange) {
      opts.current.onViewChange(next, { width: boxEl.clientWidth, height: boxEl.clientHeight });
    }
  }, []);

  const clearTapTimer = useCallback(() => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
    tapTimer.current = null;
  }, []);

  const stagePoint = useCallback((client: Point): Point => {
    const rect = stage.current?.getBoundingClientRect();
    return rect ? toStagePoint(client, rect) : { x: 0, y: 0 };
  }, []);

  const zoomTo = useCallback(
    (scale: number, focal: Point, animate: boolean) => {
      const layout = readLayout();
      if (!layout || !opts.current.zoomable) return;
      apply(zoomAt(layout, view.current, scale, focal, { min: 1, max: opts.current.cap }), animate);
    },
    [apply, readLayout],
  );

  const api = useMemo<ZoomPanApi>(
    () => ({
      toggle: (focalClient) => {
        const layout = readLayout();
        if (!layout) return;
        const focal = focalClient ? stagePoint(focalClient) : layout.rest;
        zoomTo(toggleScale(view.current.scale, opts.current.cap), focal, true);
      },
      step: (direction) => {
        const layout = readLayout();
        if (!layout) return;
        zoomTo(stepScale(view.current.scale, direction, opts.current.cap), layout.rest, true);
      },
      fit: () => apply(FIT_VIEW, true),
      pan: (x, y) => {
        const layout = readLayout();
        if (!layout || !isZoomed(view.current.scale)) return;
        apply(
          panBy(
            layout,
            view.current,
            -x * ARROW_PAN_FRACTION * layout.box.width,
            -y * ARROW_PAN_FRACTION * layout.box.height,
          ),
          true,
        );
      },
      isZoomed: () => zoomedRef.current,
    }),
    [apply, readLayout, stagePoint, zoomTo],
  );

  // A different picture, or a resize that changes the fitted size, starts from a clean view.
  const fitKey = `${Math.round(options.fit.width)}x${Math.round(options.fit.height)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the fitted size itself.
  useEffect(() => {
    const layout = readLayout();
    apply(layout ? clampView(layout, view.current) : FIT_VIEW, false);
  }, [fitKey, apply, readLayout]);

  // A cap that falls below the scale on show (the original turned out smaller than the allowance)
  // brings the picture back to it, about the centre, rather than leaving it past its pixels.
  useEffect(() => {
    const layout = readLayout();
    if (!layout || view.current.scale <= options.cap) return;
    apply(
      zoomAt(
        layout,
        view.current,
        options.cap,
        { x: layout.rest.x, y: layout.rest.y },
        {
          min: 1,
          max: options.cap,
        },
      ),
      true,
    );
  }, [options.cap, apply, readLayout]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new picture is a new key.
  useEffect(() => {
    clearTapTimer();
    lastTap.current = null;
    apply(FIT_VIEW, false);
  }, [options.resetKey, apply, clearTapTimer]);

  useEffect(() => clearTapTimer, [clearTapTimer]);

  // React attaches wheel listeners as passive, which cannot stop the browser zooming the page on
  // a trackpad pinch (ctrl + wheel), so this one is attached by hand.
  const wheelLogic = useRef<(event: WheelEvent) => void>(() => {});
  wheelLogic.current = (event: WheelEvent) => {
    const layout = readLayout();
    if (!layout || !opts.current.zoomable) return;
    if (event.ctrlKey) {
      event.preventDefault();
      const next = view.current.scale * Math.exp(-event.deltaY * WHEEL_ZOOM_RATE);
      zoomTo(next, stagePoint({ x: event.clientX, y: event.clientY }), false);
    } else if (isZoomed(view.current.scale)) {
      event.preventDefault();
      apply(panBy(layout, view.current, -event.deltaX, -event.deltaY), false);
    }
  };
  const wheelListener = useCallback((event: WheelEvent) => wheelLogic.current(event), []);
  const stageRef = useCallback<RefCallback<HTMLElement>>(
    (node) => {
      stage.current?.removeEventListener("wheel", wheelListener);
      stage.current = node;
      node?.addEventListener("wheel", wheelListener, { passive: false });
    },
    [wheelListener],
  );

  const beginDrag = (origin: Point, pointerType: string, moved: boolean) => {
    gesture.current = {
      kind: "drag",
      origin,
      startView: view.current,
      startTime: performance.now(),
      pointerType,
      moved,
      axis: null,
    };
  };

  const beginPinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return;
    clearTapTimer();
    if (!isZoomed(view.current.scale)) apply(FIT_VIEW, false);
    gesture.current = {
      kind: "pinch",
      startDistance: Math.max(1, distance(a, b)),
      startMid: stagePoint(midpoint(a, b)),
      startView: view.current,
    };
    if (layer.current) layer.current.style.transition = "none";
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (fromTarget(event, OWN_POINTER)) return;
    lastPointerType.current = event.pointerType;
    swallowClick.current = false;
    pressedOnContent.current = fromTarget(event, NOT_EMPTY);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured; the gesture then simply ends.
    }
    pointers.current.set(event.pointerId, {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      type: event.pointerType,
    });
    if (pointers.current.size === 2 && opts.current.zoomable) beginPinch();
    else if (pointers.current.size === 1)
      beginDrag({ x: event.clientX, y: event.clientY }, event.pointerType, false);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const tracked = pointers.current.get(event.pointerId);
    if (!tracked) return;
    tracked.x = event.clientX;
    tracked.y = event.clientY;
    const g = gesture.current;
    const layout = readLayout();
    if (!g || !layout) return;

    if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const mid = stagePoint(midpoint(a, b));
      const scale = (g.startView.scale * distance(a, b)) / g.startDistance;
      const zoomed = zoomAt(layout, g.startView, scale, g.startMid, {
        min: MIN_PINCH_SCALE,
        max: opts.current.cap,
      });
      apply(
        clampView(layout, {
          scale: zoomed.scale,
          x: zoomed.x + (mid.x - g.startMid.x),
          y: zoomed.y + (mid.y - g.startMid.y),
        }),
        false,
      );
      swallowClick.current = true;
      return;
    }

    const dx = event.clientX - g.origin.x;
    const dy = event.clientY - g.origin.y;
    if (!g.moved && isTap({ dx, dy })) return;
    g.moved = true;
    swallowClick.current = true;

    if (isZoomed(view.current.scale)) {
      apply(panBy(layout, g.startView, dx, dy), false);
      return;
    }
    // Fitted: a touch swipe drags the picture along its axis; a mouse drag does nothing.
    if (g.pointerType === "mouse") return;
    g.axis ??= dragAxis({ dx, dy });
    if (g.axis === "x") apply({ scale: 1, x: dx * FOLLOW, y: 0 }, false);
    else if (g.axis === "y") apply({ scale: 1, x: 0, y: Math.max(0, dy) * FOLLOW }, false);
  };

  const finishPinch = (layout: ViewerLayout | null) => {
    if (view.current.scale < 1) apply(FIT_VIEW, true);
    else if (layout) apply(clampView(layout, view.current), false);
    const [remaining] = [...pointers.current.values()];
    // A finger left over after a pinch carries on panning a zoomed picture. When the pinch ended
    // fitted (it sprang back from below fit, or came back to it), that finger does nothing more,
    // so it cannot swipe to another picture by accident.
    if (remaining && isZoomed(view.current.scale)) {
      beginDrag({ x: remaining.x, y: remaining.y }, remaining.type, true);
    } else {
      gesture.current = null;
    }
  };

  const handleTap = (event: ReactPointerEvent<HTMLElement>) => {
    const tap: TapRecord = { x: event.clientX, y: event.clientY, at: performance.now() };
    const onPicture = pressedOnContent.current;
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null;
      clearTapTimer();
      if (opts.current.zoomable) {
        zoomTo(toggleScale(view.current.scale, opts.current.cap), stagePoint(tap), true);
      }
      return;
    }
    lastTap.current = tap;
    clearTapTimer();
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      lastTap.current = null;
      opts.current.onSingleTap({ onPicture });
    }, DOUBLE_TAP_MS);
  };

  const finishDrag = (
    event: ReactPointerEvent<HTMLElement>,
    g: Extract<Gesture, { kind: "drag" }>,
  ) => {
    gesture.current = null;
    const summary: DragSummary = {
      dx: event.clientX - g.origin.x,
      dy: event.clientY - g.origin.y,
      duration: performance.now() - g.startTime,
      pointerType: g.pointerType,
    };
    if (!g.moved) {
      // A mouse click is the click handler's; a touch or pen tap is counted here.
      if (g.pointerType !== "mouse") handleTap(event);
      return;
    }
    if (isZoomed(view.current.scale)) return;
    const outcome = classifySwipe(summary, false);
    if (outcome === "none") {
      apply(FIT_VIEW, true);
      return;
    }
    // The next picture takes the layer's place, so it is at rest at once.
    apply(FIT_VIEW, false);
    opts.current.onSwipe(outcome);
  };

  const release = (event: ReactPointerEvent<HTMLElement>) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === "pinch") {
      if (pointers.current.size < 2) finishPinch(readLayout());
      return;
    }
    if (g?.kind === "drag" && pointers.current.size === 0) finishDrag(event, g);
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLElement>) => {
    if (!pointers.current.delete(event.pointerId)) return;
    swallowClick.current = true;
    const g = gesture.current;
    if (g?.kind === "pinch") {
      if (pointers.current.size < 2) finishPinch(readLayout());
      return;
    }
    gesture.current = null;
    apply(isZoomed(view.current.scale) ? view.current : FIT_VIEW, true);
  };

  const onClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (lastPointerType.current !== "mouse") return;
    if (isZoomed(view.current.scale) || pressedOnContent.current || fromTarget(event, NOT_EMPTY))
      return;
    opts.current.onEmptyClick();
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (lastPointerType.current !== "mouse" || fromTarget(event, OWN_POINTER)) return;
    zoomTo(
      toggleScale(view.current.scale, opts.current.cap),
      stagePoint({ x: event.clientX, y: event.clientY }),
      true,
    );
  };

  return {
    stageRef,
    boxRef: useCallback((node) => {
      box.current = node;
    }, []),
    layerRef: useCallback((node) => {
      layer.current = node;
    }, []),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: release,
      onPointerCancel,
      onClick,
      onDoubleClick,
    },
    api,
  };
}
