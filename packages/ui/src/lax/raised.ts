import * as React from "react";

/**
 * A callback ref for a notice or error that appears in response to the user: it sets
 * `data-lax-raised` on an element that mounts after its owner has (docs/design/motion-coverage.md,
 * MC4), which is what motion.css fades in. The owner must already be mounted when the element
 * is, so one that is in the first render (server HTML, a client navigation, an autofocused
 * page) never carries it. The attribute lands in the commit that creates the element, before its
 * first style.
 */
export function useRaisedRef<T extends HTMLElement>(): (element: T | null) => void {
  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    // StrictMode (on in every app) runs mount, cleanup, mount in development and re-attaches the
    // ref between the last two: without this reset the re-attach would see `mounted` still set
    // from the first pass and mark what was in the first render.
    return () => {
      mounted.current = false;
    };
  }, []);
  return React.useCallback((element: T | null) => {
    if (element && mounted.current) element.setAttribute("data-lax-raised", "");
  }, []);
}
