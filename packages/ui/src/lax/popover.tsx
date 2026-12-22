"use client";

import { Popover as PopoverPrimitive } from "radix-ui";
import * as React from "react";
import { usePopoverPortal } from "../lib/portal-container.js";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";

/*
 * A popover is a small raised panel anchored to a button: an explainer, a switcher, a picker.
 * It is not a menu (a menu is a list of commands, `Menu`) and not a dialog (a dialog blocks the
 * page, `Dialog`). It is non-modal: the page stays readable and reachable, focus moves into the
 * panel on opening, Escape or a click outside closes it, and focus returns to the trigger.
 */

/**
 * Inside a centred dialog or other transformed modal the popover opens modally (it owns its scroll
 * lock); elsewhere it is non-modal. Pass `modal` to override.
 */
export function Popover({ modal, ...props }: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const portal = usePopoverPortal();
  return <PopoverPrimitive.Root modal={modal ?? portal.modal} {...props} />;
}
export const PopoverTrigger = PopoverPrimitive.Trigger;
/** Anchors the panel to another element than the trigger: a field, or a label that opens it. */
export const PopoverAnchor = PopoverPrimitive.Anchor;
/** A button inside the panel that closes it. */
export const PopoverClose = PopoverPrimitive.Close;

export type PopoverContentProps = React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>;

/**
 * The panel: the menu surface (8px radius, hairline, shadow md) at 288px, never wider than the
 * screen less the 16px gutters. Give it `aria-label` (or `aria-labelledby`) so it is announced as
 * a named group; set a width with `className` (`w-80`, `w-(--radix-popover-trigger-width)`).
 */
export const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  PopoverContentProps
>(({ className, align = "center", sideOffset = 6, collisionPadding = 16, ...props }, ref) => {
  const layer = useLayerAttributes();
  const { container, ready } = usePopoverPortal();
  if (!ready) return null;
  return (
    <PopoverPrimitive.Portal {...(container ? { container } : {})}>
      <PopoverPrimitive.Content
        ref={ref}
        data-slot="popover-content"
        data-lax-motion="float"
        data-lenis-prevent
        {...layer}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "z-[var(--z-floating,70)] w-72 max-w-[calc(100vw-2rem)] rounded-lax-menu border border-lax-line bg-lax-raised p-4 font-lax text-lax-ui text-lax-fg shadow-lax-md outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
});
PopoverContent.displayName = "PopoverContent";
