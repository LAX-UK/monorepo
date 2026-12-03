"use client";

import * as React from "react";
import { returnFocusTarget } from "./return-focus-target.js";

/**
 * Returns focus to whatever opened an overlay once it closes. Dialogs and sheets open from
 * state rather than from a trigger element, so without this focus would fall back to the page
 * body and keyboard users would lose their place. Pass the result as `onCloseAutoFocus`.
 */
export function useReturnFocus(
  open: boolean,
  /**
   * Where focus goes when the element that opened the overlay is gone or nothing was focused,
   * e.g. the overlay opened from a keyboard shortcut or the list re-rendered its rows.
   */
  fallback?: () => HTMLElement | null,
): (event: Event) => void {
  const target = React.useRef<HTMLElement | null>(null);
  const wasOpen = React.useRef(false);
  const fallbackRef = React.useRef(fallback);
  fallbackRef.current = fallback;
  // Read during render, before the overlay mounts and moves focus inside itself.
  if (open && !wasOpen.current && typeof document !== "undefined") {
    target.current = returnFocusTarget(document.activeElement);
  }
  wasOpen.current = open;

  return React.useCallback((event: Event) => {
    const captured = target.current;
    target.current = null;
    const element = captured?.isConnected ? captured : (fallbackRef.current?.() ?? null);
    if (!element?.isConnected) return;
    event.preventDefault();
    focusWhenInteractive(element);
  }, []);
}

/**
 * Focuses the element now, or on the next frame when it sits inside an `inert` region: a phone
 * tab bar goes inert while a modal is open and only comes back once the modal has gone, and an
 * inert element cannot take focus.
 */
function focusWhenInteractive(element: HTMLElement): void {
  if (!element.closest("[inert]")) {
    element.focus({ preventScroll: true });
    return;
  }
  requestAnimationFrame(() => {
    if (element.isConnected) element.focus({ preventScroll: true });
  });
}
