"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";
import { openAutoFocusProps } from "./dialog-focus.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

export type DrawerSide = "left" | "right";

export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The edge the drawer slides from, at every width. */
  side?: DrawerSide;
  /**
   * The control that opens the drawer, rendered as-is. It is wired as the dialog's trigger, so it
   * carries `aria-controls`, `aria-expanded` and `aria-haspopup="dialog"`.
   */
  trigger?: React.ReactElement;
  /**
   * The top of the drawer. It must hold a `DrawerTitle`, which names the dialog, and may hold a
   * `DrawerDescription`, which describes it.
   */
  header: React.ReactNode;
  /** The body, laid out by the drawer's column gap. It scrolls with the drawer. */
  children?: React.ReactNode;
  /** Pinned to the bottom of the drawer when the content is shorter than the screen. */
  footer?: React.ReactNode;
  /** A Close button in the top-right corner, after the footer in focus order. */
  showClose?: boolean;
  closeLabel?: string;
  /** Where focus lands on opening; by default the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** The drawer's width, as a width class. */
  widthClassName?: string;
  /**
   * The panel's surface classes (background, border colour, shadow, spacing), for a product that
   * paints its chrome with its own surface tokens. Merged over the kit's.
   */
  className?: string;
  /** The scrim's colour classes, for the same reason. Merged over the kit's. */
  overlayClassName?: string;
};

const SIDE: Record<DrawerSide, string> = {
  left: "left-0 border-r",
  right: "right-0 border-l",
};

/**
 * A full-height panel from the left or right edge, at every width: a navigation menu or a panel
 * of options. Unlike `Dialog` it takes a header the caller lays out (an avatar beside a name), and
 * the body is not a separate scroll region: the whole drawer scrolls and the footer sits at the
 * bottom. Radix gives it the dialog role, a focus trap, Escape and the scrim to close, and the
 * scroll lock; focus goes back to whatever opened it, a frame late when that is inside a region
 * that was inert while the drawer was open (a phone tab bar).
 */
export function Drawer({
  open,
  onOpenChange,
  side = "right",
  trigger,
  header,
  children,
  footer,
  showClose = true,
  closeLabel = "Close",
  initialFocusRef,
  widthClassName = "w-[min(85vw,22rem)]",
  className,
  overlayClassName,
}: DrawerProps) {
  const layer = useLayerAttributes();
  const returnFocus = useReturnFocus(open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <Scrim className={overlayClassName} />
        <DialogPrimitive.Content
          {...layer}
          data-lax-motion="sheet"
          data-side={side}
          onCloseAutoFocus={returnFocus}
          {...openAutoFocusProps(initialFocusRef)}
          className={cn(
            "fixed inset-y-0 z-[var(--z-overlay,60)] flex h-full flex-col gap-6 overflow-y-auto outline-none",
            "border-lax-line bg-lax-raised p-6 text-lax-fg shadow-lax-lg",
            SIDE[side],
            widthClassName,
            className,
          )}
        >
          {header}
          {children}
          {footer ? <div className="mt-auto">{footer}</div> : null}
          {showClose ? (
            <DialogPrimitive.Close
              aria-label={closeLabel}
              className="lax-focus absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-lax-control opacity-70 transition-[opacity,background-color] hover:bg-lax-hover hover:opacity-100"
            >
              <X aria-hidden className="size-5" />
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Names the drawer; place it in the header. */
export const DrawerTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("font-semibold text-lax-fg", className)}
    {...props}
  />
));
DrawerTitle.displayName = "DrawerTitle";

/** Describes the drawer under its title; place it in the header. */
export const DrawerDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-lax-muted", className)} {...props} />
));
DrawerDescription.displayName = "DrawerDescription";
