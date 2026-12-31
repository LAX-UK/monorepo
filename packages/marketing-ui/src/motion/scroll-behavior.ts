/**
 * The `behavior` for a native `scrollIntoView` or `scrollTo` call: `"auto"` (an instant jump) when
 * the visitor has reduced motion, `"smooth"` otherwise. The in-app setting (`data-reduce-motion`)
 * wins over the system preference. Client-only: call it from an event handler or effect.
 */
export const scrollBehavior = (): "auto" | "smooth" => {
  const o = document.documentElement.dataset.reduceMotion;
  return o === "force-allow" ||
    (o !== "force-reduce" && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    ? "smooth"
    : "auto";
};
