import { LAX_MARK_BOUNDS, LAX_MARK_INK_PATHS, LAX_MARK_MIST_PATHS } from "./lax-mark-paths.js";

/**
 * The plain LAX mark on its own, for a page that draws only the mark and must not ship the
 * lockup table (every product's descriptor and tagline outlines). It is the same geometry and
 * colours as `laxLockup("mark")` and `laxLockupColors("mark", scheme)`, which read them from here.
 */
export type LaxMarkScheme = "light" | "dark";

/** The mark's strokes in ink, per scheme. */
export const LAX_MARK_INK: Readonly<Record<LaxMarkScheme, string>> = {
  light: "#010101",
  dark: "#ffffff",
};

/** The light-grey slash across the X, in both schemes. */
export const LAX_MARK_MIST = "#b9bac0";

const round = (value: number): number => Math.round(value * 100) / 100;

/** The mark's frame, as `laxLockup("mark")` gives it. */
export const LAX_MARK = {
  viewBox: `0 ${round(LAX_MARK_BOUNDS.y)} ${round(LAX_MARK_BOUNDS.width)} ${round(LAX_MARK_BOUNDS.height)}`,
  width: round(LAX_MARK_BOUNDS.width),
  height: round(LAX_MARK_BOUNDS.height),
  ink: LAX_MARK_INK_PATHS,
  mist: LAX_MARK_MIST_PATHS,
} as const;
