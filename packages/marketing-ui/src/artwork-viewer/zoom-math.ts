/**
 * The zoom and pan arithmetic of the artwork viewer, with no DOM in it.
 *
 * One transform on one layer: `translate(x, y) scale(s)` about the layer's own centre. The layer
 * is the picture fitted into the stage's picture box, so at scale 1 it sits at rest, and `x`, `y`
 * move its centre away from that rest position. Every point is in pixels measured from the
 * stage's centre.
 */

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** The picture's place in the stage: where the layer rests, and its fitted size. */
export type ViewerLayout = {
  /** The visible box between the top and bottom chrome, which the fitted picture is centred in. */
  box: Size;
  /** The layer's resting centre, from the stage's centre (the picture box is not centred). */
  rest: Point;
  fit: Size;
};

export type ViewState = { scale: number; x: number; y: number };

export const FIT_VIEW: ViewState = { scale: 1, x: 0, y: 0 };

/** The most a picture zooms, as a multiple of its fitted size. */
export const MAX_ZOOM = 3;
/** Where a double-tap or double-click lands, unless the picture's own pixels run out first. */
export const DOUBLE_TAP_ZOOM = 2.5;
/** How far a pinch may pull below fitted before it springs back. */
export const MIN_PINCH_SCALE = 0.6;
/** One press of + or -. */
export const ZOOM_STEP = 1.5;
/** One press of an arrow while zoomed: a tenth of the view. */
export const ARROW_PAN_FRACTION = 0.1;
/** A scale this close to 1 counts as fitted. */
const FITTED_EPSILON = 0.001;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isZoomed(scale: number): boolean {
  return scale > 1 + FITTED_EPSILON;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The largest box of the picture's own shape that fits inside `box` (never cropped). */
export function fitWithin(box: Size, natural: Size): Size {
  if (box.width <= 0 || box.height <= 0 || natural.width <= 0 || natural.height <= 0) {
    return { width: Math.max(0, box.width), height: Math.max(0, box.height) };
  }
  const ratio = Math.min(box.width / natural.width, box.height / natural.height);
  return { width: natural.width * ratio, height: natural.height * ratio };
}

/**
 * How far the picture zooms: at most 3x its fitted size, and never past one picture pixel per
 * screen pixel, so a small file never shows blurred pixels. Without a known width it is 3x.
 */
export function maxScale(fitWidth: number, naturalWidth: number | undefined): number {
  if (!naturalWidth || naturalWidth <= 0 || fitWidth <= 0) return MAX_ZOOM;
  return clamp(naturalWidth / fitWidth, 1, MAX_ZOOM);
}

/**
 * The range the layer's centre may move over along one axis at some scale. The layer rests at the
 * box's centre, so a picture larger than the box can move until either of its edges meets the box
 * edge (no rubber band, no gap), and a smaller one stays where it rests. Each axis is judged on its
 * own: a picture narrower than the box but taller than it pans up and down only.
 */
function axisRange(shown: number, box: number): [number, number] {
  if (shown <= box) return [0, 0];
  const slack = (shown - box) / 2;
  return [-slack, slack];
}

export function panBounds(
  layout: ViewerLayout,
  scale: number,
): { x: [number, number]; y: [number, number] } {
  const s = Math.max(1, scale);
  return {
    x: axisRange(layout.fit.width * s, layout.box.width),
    y: axisRange(layout.fit.height * s, layout.box.height),
  };
}

/** The view with its pan held inside the picture's edges. */
export function clampView(layout: ViewerLayout, view: ViewState): ViewState {
  const bounds = panBounds(layout, view.scale);
  return {
    scale: view.scale,
    x: clamp(view.x, bounds.x[0], bounds.x[1]),
    y: clamp(view.y, bounds.y[0], bounds.y[1]),
  };
}

/**
 * Zooms to `nextScale` keeping the picture point under `focal` where it is. The result is held to
 * `[min, max]` and inside the picture's edges.
 */
export function zoomAt(
  layout: ViewerLayout,
  view: ViewState,
  nextScale: number,
  focal: Point,
  limits: { min: number; max: number },
): ViewState {
  const scale = clamp(nextScale, limits.min, limits.max);
  const ratio = scale / view.scale;
  // The layer's centre from the stage centre is rest + (x, y); the point under the focal keeps its
  // offset from that centre, scaled by the change.
  const centreX = layout.rest.x + view.x;
  const centreY = layout.rest.y + view.y;
  const x = focal.x - (focal.x - centreX) * ratio - layout.rest.x;
  const y = focal.y - (focal.y - centreY) * ratio - layout.rest.y;
  return clampView(layout, { scale, x, y });
}

export function panBy(layout: ViewerLayout, view: ViewState, dx: number, dy: number): ViewState {
  return clampView(layout, { scale: view.scale, x: view.x + dx, y: view.y + dy });
}

/** One step of + (`1`) or - (`-1`); a step down that lands next to fitted lands on fitted. */
export function stepScale(scale: number, direction: 1 | -1, cap: number): number {
  if (direction === 1) return Math.min(cap, scale * ZOOM_STEP);
  const next = scale / ZOOM_STEP;
  return next < 1 + (ZOOM_STEP - 1) / 10 ? 1 : next;
}

/** Where a double-tap, double-click or the Zoom button goes: out to fitted, or in. */
export function toggleScale(scale: number, cap: number): number {
  return isZoomed(scale) ? 1 : Math.min(DOUBLE_TAP_ZOOM, cap);
}

/** A client point in the stage-centred coordinates the maths uses. */
export function toStagePoint(
  client: Point,
  stageRect: Pick<DOMRect, "left" | "top" | "width" | "height">,
): Point {
  return {
    x: client.x - (stageRect.left + stageRect.width / 2),
    y: client.y - (stageRect.top + stageRect.height / 2),
  };
}

/** A rectangle as fractions of the whole picture, each from 0 to 1. */
export type Fractions = { left: number; top: number; width: number; height: number };

/**
 * The part of the picture inside the box, as fractions of the picture: what a small map of the
 * zoomed picture outlines. At fitted it is the whole picture.
 */
export function visibleFractions(view: ViewState, fit: Size, box: Size): Fractions {
  const axis = (shown: number, boxLength: number, offset: number): [number, number] => {
    if (shown <= 0) return [0, 1];
    const length = Math.min(1, boxLength / shown);
    const centre = 0.5 - offset / shown;
    return [clamp(centre - length / 2, 0, 1 - length), length];
  };
  const [left, width] = axis(fit.width * view.scale, box.width, view.x);
  const [top, height] = axis(fit.height * view.scale, box.height, view.y);
  return { left, top, width, height };
}
