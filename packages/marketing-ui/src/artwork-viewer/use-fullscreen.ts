"use client";

import { useCallback, useEffect, useState } from "react";

export type FullscreenBinding = {
  /** Whether the browser lets this page go full screen (iPhones, for one, do not). */
  supported: boolean;
  active: boolean;
  toggle: () => void;
};

/**
 * Full screen for the viewer's own dialog, where the browser allows it. A failed request (the
 * browser may refuse) leaves things as they were; the viewer already fills the window.
 */
export function useFullscreen(target: () => HTMLElement | null): FullscreenBinding {
  const [supported] = useState(
    () => typeof document !== "undefined" && document.fullscreenEnabled === true,
  );
  const [active, setActive] = useState(false);

  useEffect(() => {
    const sync = () => setActive(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    void target()
      ?.requestFullscreen()
      .catch(() => {});
  }, [target]);

  return { supported, active, toggle };
}
