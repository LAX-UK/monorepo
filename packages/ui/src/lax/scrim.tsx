"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "../lib/utils.js";
import { useLayerAttributes } from "./density.js";

/**
 * The page dimmer behind every kit dialog, drawer and palette: it fades on the scrim motion
 * tokens and sits on the overlay layer. Clicking it closes the dialog (Radix).
 */
export function Scrim({ className }: { className?: string | undefined }) {
  const layer = useLayerAttributes();
  return (
    <DialogPrimitive.Overlay
      {...layer}
      data-lax-motion="scrim"
      className={cn("fixed inset-0 z-[var(--z-overlay,60)] bg-lax-scrim", className)}
    />
  );
}
