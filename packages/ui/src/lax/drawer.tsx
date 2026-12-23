"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { usePortalContainerScope } from "../lib/portal-container.js";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

export type DrawerSide = "left" | "right" | "bottom";

export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The edge the drawer slides from, at every width. `bottom` is a full-width sheet with rounded
   * top corners, a drag-handle strip and a body that scrolls within 85dvh.
   */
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
  /** An id for the panel, for a trigger kept outside the drawer that points `aria-controls` at it. */
  contentId?: string;
  /**
   * The id of a visible element that names the dialog (a field's label), used instead of the
   * `DrawerTitle`, which then only satisfies Radix.
   */
  labelledBy?: string;
  /**
   * The id of the element that describes the dialog. `null` says there is no description, for a
   * panel whose title is enough; left out, a `DrawerDescription` in the header is used.
   */
  describedBy?: string | null;
  /** The drawer's width, as a width class. Ignored for the bottom side, which is full width. */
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
  left: "inset-y-0 left-0 h-full border-r",
  right: "inset-y-0 right-0 h-full border-l",
  bottom:
    "inset-x-0 bottom-0 max-h-[85dvh] w-full rounded-t-lax-card border-t pb-[max(1.5rem,env(safe-area-inset-bottom))]",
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
  contentId,
  labelledBy,
  describedBy,
  widthClassName = "w-[min(85vw,22rem)]",
  className,
  overlayClassName,
}: DrawerProps) {
  const layer = useLayerAttributes();
  const scope = usePortalContainerScope<HTMLDivElement>();
  const returnFocus = useReturnFocus(open);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <Scrim className={overlayClassName} />
        <DialogPrimitive.Content
          ref={scope.ref}
          {...layer}
          data-lax-motion="sheet"
          data-side={side}
          {...(contentId ? { id: contentId } : {})}
          {...(labelledBy ? { "aria-labelledby": labelledBy } : {})}
          {...(describedBy !== undefined ? { "aria-describedby": describedBy ?? undefined } : {})}
          data-lenis-prevent=""
          onCloseAutoFocus={returnFocus}
          className={cn(
            "fixed z-[var(--z-overlay,60)] flex flex-col gap-6 overflow-y-auto overscroll-contain outline-none",
            "border-lax-line bg-lax-raised p-6 text-lax-fg shadow-lax-lg",
            SIDE[side],
            side === "bottom" ? "pt-8" : widthClassName,
            className,
          )}
        >
          {scope.provide(
            <>
              {side === "bottom" ? (
                <div
                  aria-hidden
                  data-slot="drawer-handle"
                  className="absolute inset-x-0 top-3 mx-auto h-1.5 w-9 rounded-full bg-lax-line-strong"
                />
              ) : null}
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
            </>,
          )}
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
