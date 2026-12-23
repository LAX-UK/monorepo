/**
 * Focuses the control a person returns to after signing in again, and centres it, so it and the
 * prompt under it clear the fixed bottom tab bar on a short phone. The scroll is instant, so it
 * needs no reduced-motion variant.
 */
export function focusForResume(element: HTMLElement | null): void {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView?.({ block: "center", behavior: "auto" });
}
