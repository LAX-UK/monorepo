"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";
import { useLayerAttributes } from "./density.js";
import { DenseDialog, type DenseDialogSize, isDenseDialogSize } from "./dialog-dense.js";
import { openAutoFocusProps } from "./dialog-focus.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

export type DialogPlacement = "center" | "side";

/** Centred dialog widths from 768px: 520px by default, 640 wide, 768 xl, 1024 2xl. */
export type ClientDialogSize = "default" | "wide" | "xl" | "2xl";

/**
 * A width for the dialog. The client sizes are the workspace dialog; the `dense-` sizes (440, 560
 * and 960px) are the staff tools' dialog, with its own padding, type scale and footer. A dense
 * dialog is always centred, has no Close button, and ignores `placement`, `wide`, `bleed` and
 * `footerLayout`.
 */
export type DialogSize = ClientDialogSize | DenseDialogSize;

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One or two sentences under the title; read as the dialog's description. */
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** The actions, right-aligned on a hairline: Cancel, then the one primary. */
  footer?: React.ReactNode;
  /**
   * `stacked` puts the footer's buttons one under another on a phone, the last (the primary) on
   * top at full width, so a long label such as "Confirm maximum of £125,000" keeps its padding.
   */
  footerLayout?: "row" | "stacked";
  /**
   * `center` is a dialog (520px, or 640px with `wide`); `side` is a sheet on the right (400px),
   * for filters. On a phone both become a bottom sheet with a grab handle.
   */
  placement?: DialogPlacement;
  wide?: boolean;
  /**
   * A width for a centred dialog that needs more than `wide`, such as media beside text. Wins
   * over `wide`.
   */
  size?: DialogSize;
  /**
   * The children fill the dialog edge to edge and lay themselves out (an image beside text).
   * The title and description are then read aloud only, and Close floats over the top right
   * corner instead of sitting in a header.
   */
  bleed?: boolean;
  /** Where focus lands on opening; by default the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /**
   * Where focus goes on closing when the control that opened the dialog is gone (a button that
   * the action just replaced). Without it focus would fall back to the page.
   */
  returnFocusFallback?: () => HTMLElement | null;
};

/** Phone first: a bottom sheet inset by the 16px gutter; from 768px a centred dialog or a right-hand sheet. */
const PLACEMENT: Record<DialogPlacement, string> = {
  center: cn(
    "md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:max-h-[calc(100dvh-4rem)] md:w-[calc(100%-4rem)] md:-translate-x-1/2 md:-translate-y-1/2",
  ),
  side: cn(
    "md:inset-y-0 md:right-0 md:left-auto md:top-0 md:max-h-none md:w-[400px] md:max-w-[calc(100%-2rem)] md:border-y-0 md:border-r-0",
    "md:rounded-none",
  ),
};

const WIDTH: Record<ClientDialogSize, string> = {
  default: "md:max-w-[520px]",
  wide: "md:max-w-[640px]",
  xl: "md:max-w-[768px]",
  "2xl": "md:max-w-[1024px]",
};

/**
 * One dialog for the client workspace and the staff tools, as a focused task over the page. The
 * title and footer stay put while a tall body scrolls, so the actions are always in reach. On a
 * phone it rises from the bottom as a rounded card inset by the 16px gutter (grab handle, clear of
 * the safe area); from 768px it is a 12px-radius dialog, or a right-hand sheet for filters. Radix gives it the dialog role, a
 * focus trap, Escape to close and focus back on the control that opened it.
 */
export function Dialog({ size, ...props }: DialogProps) {
  if (isDenseDialogSize(size)) {
    const { open, onOpenChange, title, description, children, footer } = props;
    return (
      <DenseDialog
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        description={description}
        footer={footer}
        size={size}
        initialFocusRef={props.initialFocusRef}
        returnFocusFallback={props.returnFocusFallback}
      >
        {children}
      </DenseDialog>
    );
  }
  return <ClientDialog size={size} {...props} />;
}

function ClientDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  footerLayout = "row",
  placement = "center",
  wide = false,
  size,
  bleed = false,
  initialFocusRef,
  returnFocusFallback,
}: Omit<DialogProps, "size"> & { size: ClientDialogSize | undefined }) {
  const layer = useLayerAttributes();
  const returnFocus = useReturnFocus(open, returnFocusFallback);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <Scrim />
        <DialogPrimitive.Content
          {...layer}
          data-lax-motion="dialog"
          onCloseAutoFocus={returnFocus}
          data-placement={placement}
          {...openAutoFocusProps(initialFocusRef)}
          className={cn(
            "fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] z-[var(--z-overlay,60)] flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden",
            "rounded-lax-card border border-lax-line bg-lax-raised text-lax-fg shadow-lax-lg outline-none",
            PLACEMENT[placement],
            placement === "center" && WIDTH[size ?? (wide ? "wide" : "default")],
          )}
        >
          <div aria-hidden className="flex justify-center pt-2 md:hidden" data-grab-handle="">
            <span className="h-1 w-9 rounded-full bg-lax-line-strong" />
          </div>
          {bleed ? (
            <>
              <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                {description ?? title}
              </DialogPrimitive.Description>
              <DialogPrimitive.Close asChild>
                <Button
                  variant="secondary"
                  size="icon-md"
                  aria-label="Close"
                  className="absolute top-3 right-3 z-10 size-lax-control-lg rounded-full"
                >
                  <X aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </>
          ) : (
            <div className="flex shrink-0 items-start gap-3 px-4 pt-1 pb-3 md:px-6 md:pt-5">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <DialogPrimitive.Title className="font-lax-display text-lax-20 font-semibold text-balance text-lax-fg">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="text-lax-ui text-lax-muted">
                    {description}
                  </DialogPrimitive.Description>
                ) : (
                  <DialogPrimitive.Description className="sr-only">
                    {title}
                  </DialogPrimitive.Description>
                )}
              </div>
              <DialogPrimitive.Close asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close"
                  className="-mr-1.5 shrink-0"
                >
                  <X aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </div>
          )}
          {children ? (
            // A scrolling body must be reachable from the keyboard (WCAG 2.1.1, axe scrollable-region-focusable).
            <div
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region has to take focus to scroll by keyboard.
              tabIndex={0}
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lax-focus",
                !bleed && "px-4 pb-5 md:px-6",
              )}
            >
              {children}
            </div>
          ) : null}
          {footer ? (
            <div
              className={cn(
                "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-lax-line px-4 py-3 md:px-6 md:py-4",
                footerLayout === "stacked"
                  ? "max-md:flex-col-reverse max-md:items-stretch [&>*]:max-md:w-full"
                  : "[&>*]:max-md:flex-1",
              )}
            >
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Closes the surrounding dialog; for a footer's Cancel. */
export const DialogClose = DialogPrimitive.Close;
