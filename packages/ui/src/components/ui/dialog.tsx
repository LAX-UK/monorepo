"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { usePortalContainerScope } from "../../lib/portal-container.js";
import { cn } from "../../lib/utils.js";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-lax-motion="scrim"
    className={cn("fixed inset-0 z-[var(--z-overlay,60)] bg-black/40", className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Optional class names for the overlay (e.g. animated scrim). */
    overlayClassName?: string;
    /** Optional props merged onto the overlay (e.g. backdrop click handlers). */
    overlayProps?: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>;
    /** Optional class names for the default close button. */
    closeClassName?: string;
  }
>(({ className, overlayClassName, overlayProps, closeClassName, children, ...props }, ref) => {
  const scope = usePortalContainerScope<React.ElementRef<typeof DialogPrimitive.Content>>(ref);
  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName} {...overlayProps} />
      <DialogPrimitive.Content
        ref={scope.ref}
        data-lenis-prevent
        data-lax-motion="dialog"
        className={cn(
          "fixed top-[50%] left-[50%] z-[var(--z-overlay,60)] grid w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border border-outline-variant/20 bg-surface-container-lowest p-6 shadow-lg rounded-lg",
          className,
        )}
        {...props}
      >
        {scope.provide(children)}
        {/*
        A 44px target (CSW-70) centred where the 16px icon always sat, 24px in from the corner.
        The ring is focus-visible only: Radix focuses this button when a dialog opens, and a
        pointer user should not see a ringed box appear in the corner.
      */}
        <DialogPrimitive.Close
          className={cn(
            "absolute top-0.5 right-0.5 flex size-11 items-center justify-center rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none",
            closeClassName,
          )}
        >
          <X className="size-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

/**
 * The header keeps clear of the 44px close in the top-right corner, so a long title never runs
 * under it. On a phone the title is centred, so the inset is on both sides; from `sm` it is
 * left-aligned and only the right side is inset.
 */
const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col space-y-1.5 px-7 text-center sm:pl-0 sm:text-left", className)}
    {...props}
  />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg leading-none font-semibold tracking-tight", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-on-surface-variant", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
