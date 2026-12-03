"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";

/**
 * The page dimmer behind every kit dialog, drawer and palette: it fades on the scrim motion
 * tokens and sits on the overlay layer. Clicking it closes the dialog (Radix).
 *
 * It forwards its ref and props to the Radix overlay: the dialog portal wraps each direct child
 * in a presence check that reads the child's DOM node, so without the ref the scrim would be
 * removed at once on close instead of fading out.
 */
export const Scrim = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function Scrim({ className, ...props }, ref) {
  const layer = useLayerAttributes();
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      {...layer}
      {...props}
      data-lax-motion="scrim"
      className={cn("fixed inset-0 z-[var(--z-overlay,60)] bg-lax-scrim", className)}
    />
  );
});
