"use client";

import * as React from "react";

/*
 * A modal dialog or sheet locks page scroll and only lets the wheel and touch reach elements
 * inside its own content. A popover portaled to `document.body` sits outside that content, so a
 * non-modal popover's list could not be scrolled. There are two ways to keep it scrollable, and a
 * modal surface picks one by whether its content element is transformed:
 *
 * - Untransformed surface (the staff sheet, side drawers, full-screen dialog): publish the content
 *   element with `usePortalContainerScope`, and the popover portals into it, inside the scroll
 *   lock's allowed region. This is only safe without a `transform`, `translate`, `filter` or
 *   `contain` on the element or its ancestors: otherwise the element becomes the containing block
 *   of the popover's `position: fixed` popper, which is then positioned against, and clipped by,
 *   the modal instead of the viewport.
 * - Transformed surface (a centred dialog placed with `translate`, a vaul bottom sheet): do not
 *   publish a container. Wrap the content in `ModalBodyPortalScope`; the popover keeps portalling
 *   to `document.body` and opens as a modal Radix popover, which brings its own scroll lock and
 *   lets its list take the wheel and touch.
 */

/** Inside a modal, but its content element has not mounted yet. */
const PENDING = Symbol("portal-container-pending");
/** Inside a transformed modal: portal to the body and open the popover modally. */
const BODY_MODAL = Symbol("portal-container-body-modal");

type PortalScope = null | HTMLElement | typeof PENDING | typeof BODY_MODAL;

const PortalContainerContext = React.createContext<PortalScope>(null);

export type PopoverPortal = {
  /** The element to portal into; `undefined` means `document.body`. */
  container: HTMLElement | undefined;
  /** Whether the popover should open as a modal popover (it owns its scroll lock). */
  modal: boolean;
  /** False while the surrounding modal's content has not mounted: hold the portal until it has. */
  ready: boolean;
};

/** How a popover should portal and behave where it is rendered. */
export function usePopoverPortal(): PopoverPortal {
  const scope = React.useContext(PortalContainerContext);
  if (scope === null) return { container: undefined, modal: false, ready: true };
  if (scope === BODY_MODAL) return { container: undefined, modal: true, ready: true };
  if (scope === PENDING) return { container: undefined, modal: false, ready: false };
  return { container: scope, modal: false, ready: true };
}

/**
 * For UNTRANSFORMED modal content only (see above). Returns a ref to attach to the content
 * element (merged with a forwarded ref) and a `provide` wrapper to put around its children. The
 * popover portal is held until the element has mounted, so it never opens on the body first.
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
      <PortalContainerContext.Provider value={element ?? PENDING}>
        {children}
      </PortalContainerContext.Provider>
    ),
    [element],
  );
  return { ref, provide };
}

/**
 * For TRANSFORMED modal content: popovers inside keep portalling to `document.body` and open as
 * modal popovers, so they are not clipped by the modal and their list still scrolls.
 */
export function ModalBodyPortalScope({ children }: { children: React.ReactNode }) {
  return (
    <PortalContainerContext.Provider value={BODY_MODAL}>{children}</PortalContainerContext.Provider>
  );
}
