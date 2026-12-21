"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type * as React from "react";
import { usePortalContainerScope } from "../lib/portal-container.js";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

export type FullScreenDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read aloud as the dialog's name; nothing is shown. */
  title: string;
  /** Read aloud as the dialog's description; defaults to the title. `null` gives it none. */
  description?: string | null;
  /** Key presses anywhere inside the dialog, focus on any control included. */
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  /** The content lays itself out and brings its own Close (`DialogClose`). */
  children: React.ReactNode;
  /** Where focus lands when it opens, instead of the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Where focus goes on close when the element that opened it has left the page. */
  returnFocusFallback?: () => HTMLElement | null;
};

/**
 * A dialog that takes over the whole screen on the canvas colour, with no dimmer, grab handle,
 * border or header: the artwork viewer's shell. It is its own module, not a placement of `Dialog`,
 * so the routes that only use `Dialog` do not carry it; import it from
 * `@auction/ui/lax/full-screen-dialog`.
 *
 * Radix locks the page scroll through its overlay, so it keeps one, clear. Escape and the scroll
 * lock work as in `Dialog`, and focus returns to the opener.
 */
export function FullScreenDialog({
  open,
  onOpenChange,
  title,
  description,
  onKeyDown,
  children,
  initialFocusRef,
  returnFocusFallback,
}: FullScreenDialogProps) {
  const layer = useLayerAttributes();
  const scope = usePortalContainerScope<HTMLDivElement>();
  const returnFocus = useReturnFocus(open, returnFocusFallback);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <Scrim className="bg-transparent" />
        <DialogPrimitive.Content
          ref={scope.ref}
          {...layer}
          data-lax-motion="dialog"
          data-placement="full"
          {...(description === null ? { "aria-describedby": undefined } : {})}
          {...(onKeyDown ? { onKeyDown } : {})}
          onCloseAutoFocus={returnFocus}
          {...(initialFocusRef
            ? {
                onOpenAutoFocus: (event: Event) => {
                  if (!initialFocusRef.current) return;
                  event.preventDefault();
                  initialFocusRef.current.focus();
                },
              }
            : {})}
          className={cn(
            "fixed inset-0 z-[var(--z-overlay,60)] flex flex-col overflow-hidden",
            "bg-lax-canvas text-lax-fg outline-none",
          )}
        >
          {scope.provide(
            <>
              <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
              {description === null ? null : (
                <DialogPrimitive.Description className="sr-only">
                  {description ?? title}
                </DialogPrimitive.Description>
              )}
              <div className="relative min-h-0 flex-1">{children}</div>
            </>,
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
