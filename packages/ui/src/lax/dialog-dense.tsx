"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type * as React from "react";
import { usePortalContainerScope } from "../lib/portal-container.js";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";
import { openAutoFocusProps } from "./dialog-focus.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

/** The dense widths: 440px for a confirmation, 560px for a form, 960px for looking at images. */
export type DenseDialogSize = "sm" | "md" | "lg";

const DENSE_WIDTH: Record<DenseDialogSize, string> = {
  sm: "max-w-[440px]",
  md: "max-w-[560px]",
  lg: "max-w-[960px]",
};

export type DenseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** Defaults to `sm`. */
  size?: DenseDialogSize;
  initialFocusRef?: React.RefObject<HTMLElement | null> | undefined;
  returnFocusFallback?: (() => HTMLElement | null) | undefined;
};

/**
 * The dialog of the staff tools: centred at every width (never a bottom sheet), 20px padding, a
 * 16px title over a 13px description, and a footer on the sunken surface with the actions
 * right-aligned (the primary at the top of the stack on a phone). It has no Close button: the
 * footer's Cancel and Escape close it. Its type and spacing do not change with the density it
 * opens from.
 */
export function DenseDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "sm",
  initialFocusRef,
  returnFocusFallback,
}: DenseDialogProps) {
  const layer = useLayerAttributes();
  const scope = usePortalContainerScope<HTMLDivElement>();
  const returnFocus = useReturnFocus(open, returnFocusFallback);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <Scrim />
        <DialogPrimitive.Content
          ref={scope.ref}
          {...layer}
          data-lenis-prevent
          data-lax-motion="dialog"
          data-placement="center"
          {...(description ? {} : { "aria-describedby": undefined })}
          onCloseAutoFocus={returnFocus}
          {...openAutoFocusProps(initialFocusRef)}
          className={cn(
            "fixed top-1/2 left-1/2 z-[var(--z-overlay,60)] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden",
            "rounded-lax-card border border-lax-line bg-lax-raised text-lax-fg shadow-lax-lg outline-none",
            DENSE_WIDTH[size],
          )}
        >
          {scope.provide(
            <>
              <div className="flex shrink-0 flex-col gap-1.5 px-5 pt-5 pb-4">
                <DialogPrimitive.Title className="font-lax text-lax-16 font-semibold text-lax-fg">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="text-lax-13 text-lax-muted">
                    {description}
                  </DialogPrimitive.Description>
                ) : null}
              </div>
              {children ? (
                // Not a tab stop, as in the staff dialog: focus opens on the first field, not on the body.
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
              ) : null}
              {footer ? (
                <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-lax-line bg-lax-sunken px-5 py-3 sm:flex-row sm:justify-end">
                  {footer}
                </div>
              ) : null}
            </>,
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
