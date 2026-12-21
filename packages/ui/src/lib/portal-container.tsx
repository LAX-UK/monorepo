"use client";

import * as React from "react";

/*
 * A modal dialog or sheet locks page scroll and only lets the wheel and touch reach elements
 * inside its own content. A popover portaled to `document.body` sits outside that content, so its
 * list could not be scrolled. Modal content publishes its element here and `PopoverContent`
 * portals into it, which keeps the popover inside the scroll lock's allowed region.
 */
const PortalContainerContext = React.createContext<HTMLElement | null>(null);

/** The element floating layers should portal into, or `null` for `document.body`. */
export function usePortalContainer(): HTMLElement | null {
  return React.useContext(PortalContainerContext);
}

/**
 * For modal content: returns a ref to attach to the content element (merged with a forwarded ref)
 * and a `provide` wrapper to put around the content's children.
 */
export function usePortalContainerScope<T extends HTMLElement>(forwardedRef?: React.Ref<T>) {
  const [element, setElement] = React.useState<HTMLElement | null>(null);
  const ref = React.useCallback(
    (node: T | null) => {
      setElement(node);
      if (typeof forwardedRef === "function") forwardedRef(node);
      else if (forwardedRef) (forwardedRef as React.MutableRefObject<T | null>).current = node;
    },
    [forwardedRef],
  );
  const provide = React.useCallback(
    (children: React.ReactNode) => (
      <PortalContainerContext.Provider value={element}>{children}</PortalContainerContext.Provider>
    ),
    [element],
  );
  return { ref, provide };
}
