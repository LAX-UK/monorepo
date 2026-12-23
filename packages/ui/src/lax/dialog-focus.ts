import type * as React from "react";

/**
 * Radix's `onOpenAutoFocus` for a dialog that names where focus lands on opening. Spread the
 * result onto the content: it is empty when no element is named, so Radix keeps its default (the
 * first focusable element).
 */
export function openAutoFocusProps(
  initialFocusRef: React.RefObject<HTMLElement | null> | undefined,
): {
  onOpenAutoFocus?: (event: Event) => void;
} {
  if (!initialFocusRef) return {};
  return {
    onOpenAutoFocus: (event: Event) => {
      if (!initialFocusRef.current) return;
      event.preventDefault();
      initialFocusRef.current.focus();
    },
  };
}
