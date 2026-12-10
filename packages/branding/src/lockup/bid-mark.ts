import { BID_MARK_INK_PATHS, BID_MARK_MIST_PATHS } from "./bid-lockup-parts.js";
import { LAX_MARK_BOUNDS } from "./lax-mark-paths.js";

/**
 * Bid's mark on its own: the A holds the auction gavel, and the X sits a little further right than
 * the plain mark's. For a page that draws only Bid's mark and must not ship the lockup table. It
 * is the same geometry as the mark inside `laxLockup("bid-compact")`; the colours are the plain
 * mark's (`LAX_MARK_INK`, `LAX_MARK_MIST` from `./lax-mark`), as in every Bid lockup.
 */

/** The right edge of the slash, the mark's furthest point. */
const BID_MARK_RIGHT = 604.33;

const round = (value: number): number => Math.round(value * 100) / 100;

/** The mark's frame: the plain mark's height, widened to the slash's tip. */
export const BID_MARK = {
  viewBox: `0 ${round(LAX_MARK_BOUNDS.y)} ${round(BID_MARK_RIGHT)} ${round(LAX_MARK_BOUNDS.height)}`,
  width: round(BID_MARK_RIGHT),
  height: round(LAX_MARK_BOUNDS.height),
  ink: BID_MARK_INK_PATHS,
  mist: BID_MARK_MIST_PATHS,
} as const;
