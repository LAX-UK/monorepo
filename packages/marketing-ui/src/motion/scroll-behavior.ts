import { motionIsReduced } from "./motion-is-reduced.js";

/**
 * The `behavior` for a native `scrollIntoView`, `window.scrollTo` or `element.scrollTo` call:
 * `"auto"` (an instant jump) when the visitor has reduced motion, `"smooth"` otherwise. On the
 * server there is nobody to ask, so it answers `"auto"`. Native calls only: the Lenis engine
 * sets its own behaviour and never goes through this.
 */
export function scrollBehavior(): "auto" | "smooth" {
  if (typeof document === "undefined" || typeof matchMedia === "undefined") return "auto";
  return motionIsReduced() ? "auto" : "smooth";
}
