/**
 * What a finished one-finger drag means, and what counts as a tap. Pure, so the rules of the
 * gesture table can be tested without a pointer.
 */

export type SwipeOutcome = "previous" | "next" | "close" | "none";

/** Movement under this is a tap, not a drag. */
export const TAP_SLOP_PX = 8;
/** Two taps this close in time and place are a double-tap. */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_SLOP_PX = 40;

const SWIPE_DISTANCE_PX = 56;
const FLICK_DISTANCE_PX = 24;
const FLICK_SPEED_PX_PER_MS = 0.5;
const CLOSE_DISTANCE_PX = 90;
/** One axis must lead the other by this much for a drag to count as that axis. */
const AXIS_LEAD = 1.2;

export type DragSummary = {
  dx: number;
  dy: number;
  /** Milliseconds from the first touch to the release. */
  duration: number;
  pointerType: string;
};

export function isTap(drag: Pick<DragSummary, "dx" | "dy">): boolean {
  return Math.hypot(drag.dx, drag.dy) <= TAP_SLOP_PX;
}

/** Which axis a drag leads on, or none when it is diagonal. */
export function dragAxis(drag: Pick<DragSummary, "dx" | "dy">): "x" | "y" | null {
  const ax = Math.abs(drag.dx);
  const ay = Math.abs(drag.dy);
  if (ax > ay * AXIS_LEAD) return "x";
  if (ay > ax * AXIS_LEAD) return "y";
  return null;
}

/**
 * A swipe on a fitted picture: left or right moves through the pictures, down closes (touch only:
 * a mouse drag does nothing while fitted). A zoomed picture pans instead, so it never swipes.
 */
export function classifySwipe(drag: DragSummary, zoomed: boolean): SwipeOutcome {
  if (zoomed) return "none";
  const axis = dragAxis(drag);
  if (axis === "x") {
    if (drag.pointerType === "mouse") return "none";
    const speed = Math.abs(drag.dx) / Math.max(1, drag.duration);
    const far = Math.abs(drag.dx) >= SWIPE_DISTANCE_PX;
    const flick = Math.abs(drag.dx) >= FLICK_DISTANCE_PX && speed >= FLICK_SPEED_PX_PER_MS;
    if (!far && !flick) return "none";
    // Swiping left pulls the next picture in.
    return drag.dx < 0 ? "next" : "previous";
  }
  if (axis === "y" && drag.dy >= CLOSE_DISTANCE_PX && drag.pointerType !== "mouse") return "close";
  return "none";
}

export type TapRecord = { x: number; y: number; at: number };

/** Whether `tap` completes a double-tap that began with `previous`. */
export function isDoubleTap(previous: TapRecord | null, tap: TapRecord): boolean {
  if (!previous) return false;
  return (
    tap.at - previous.at <= DOUBLE_TAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) <= DOUBLE_TAP_SLOP_PX
  );
}
