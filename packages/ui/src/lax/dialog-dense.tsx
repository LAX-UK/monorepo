"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";
import { openAutoFocusProps } from "./dialog-focus.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

/** The dense widths: 440px for a confirmation, 560px for a form, 960px for looking at images. */
export type DenseDialogSize = "dense-sm" | "dense-md" | "dense-lg";

const DENSE_WIDTH: Record<DenseDialogSize, string> = {
  "dense-sm": "max-w-[440px]",
  "dense-md": "max-w-[560px]",
  "dense-lg": "max-w-[960px]",
};

export function isDenseDialogSize(size: string | undefined): size is DenseDialogSize {
  return size !== undefined && size in DENSE_WIDTH;
}

export type DenseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size: DenseDialogSize;
  initialFocusRef?: React.RefObject<HTMLElement | null> | undefined;
  returnFocusFallback?: (() => HTMLElement | null) | undefined;
};

/**
 * The dialog of the staff tools: centred at every width (never a bottom sheet), 20px padding, a
 * 16px title over a 13px description, and a footer on the sunken surface with the actions
 * right-aligned (the primary at the top of the stack on a phone). It has no Close button: the
 * footer's Cancel and Escape close it. Everything is fixed to the staff type scale, so it reads
 * the same whichever density it opens from.
 */
export function DenseDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size,
  initialFocusRef,
  returnFocusFallback,
}: DenseDialogProps) {
  const layer = useLayerAttributes();
  const returnFocus = useReturnFocus(open, returnFocusFallback);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <Scrim />
        <DialogPrimitive.Content
          {...layer}
          data-lax-motion="dialog"
          data-placement="center"
          onCloseAutoFocus={returnFocus}
          {...openAutoFocusProps(initialFocusRef)}
          className={cn(
            "fixed top-1/2 left-1/2 z-[var(--z-overlay,60)] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden",
            "rounded-lax-card border border-lax-line bg-lax-raised text-lax-fg shadow-lax-lg outline-none",
            DENSE_WIDTH[size],
          )}
        >
          <div className="flex shrink-0 flex-col gap-1.5 px-5 pt-5 pb-4">
            <DialogPrimitive.Title className="font-lax text-lax-16 font-semibold text-lax-fg">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="text-lax-13 text-lax-muted">
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
          </div>
          {children ? (
            <div
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region has to take focus to scroll by keyboard.
              tabIndex={0}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lax-focus"
            >
              {children}
            </div>
          ) : null}
          {footer ? (
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-lax-line bg-lax-sunken px-5 py-3 sm:flex-row sm:justify-end">
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
