/**
 * Whether motion is reduced, resolved as Bid's `useReducedMotion` does: the in-app setting
 * (`data-reduce-motion`, set before paint and by the settings page) wins over the operating
 * system's preference. Client-only. Dependency-free, so any motion helper can share it.
 */
export function motionIsReduced(root: HTMLElement = document.documentElement): boolean {
  const override = root.dataset.reduceMotion;
  if (override === "force-reduce") return true;
  if (override === "force-allow") return false;
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
