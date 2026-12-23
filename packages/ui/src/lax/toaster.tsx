"use client";

import type { ComponentProps } from "react";
import { Toaster as BaseToaster } from "../components/ui/sonner.js";
import { cn } from "../lib/utils.js";
import type { LaxDensity } from "./density.js";
import { TOAST_DURATION_MS } from "./toast-durations.js";

const TEXT_STEP: Record<LaxDensity, string> = { staff: "text-lax-13", client: "text-lax-14" };

/**
 * Feedback after an action, bottom right on desktop, above the thumb on a phone. A raised surface
 * with a hairline, 8px radius and shadow md; a sentence-case title, one optional line and at most
 * one ink action (Undo). Success and failure carry an icon, never a colour fill, and a failure the
 * person must act on belongs on the page, not in a toast.
 *
 * The toaster renders at the end of `<body>`, outside the shell, so it takes the density as a
 * prop. `mobileOffset` lifts it above a phone's bottom tab bar; `offset` (24px on every side by
 * default) lets a host lift it on desktop too, above something docked at the bottom edge.
 */
export function Toaster({
  density = "client",
  offset = 24,
  mobileOffset,
}: {
  density?: LaxDensity;
  offset?: ComponentProps<typeof BaseToaster>["offset"];
  mobileOffset?: ComponentProps<typeof BaseToaster>["mobileOffset"];
}) {
  const text = TEXT_STEP[density];
  return (
    <BaseToaster
      position="bottom-right"
      richColors={false}
      closeButton
      duration={TOAST_DURATION_MS}
      offset={offset}
      {...(mobileOffset === undefined ? {} : { mobileOffset })}
      toastOptions={{
        classNames: {
          toast:
            "font-lax rounded-lax-menu! border! border-lax-line! bg-lax-raised! text-lax-fg! shadow-lax-md!",
          title: cn("font-lax font-medium normal-case tracking-normal", text),
          description: cn("font-lax text-lax-muted!", text),
          actionButton:
            "group-[.toast]:rounded-lax-control group-[.toast]:bg-lax-ink group-[.toast]:text-lax-on-ink",
          // Sonner's own close button is 20px; targets are at least 24px.
          closeButton:
            "size-6! border-lax-line! bg-lax-raised! text-lax-muted! hover:text-lax-fg! lax-focus",
          cancelButton:
            "group-[.toast]:rounded-lax-control group-[.toast]:bg-lax-sunken group-[.toast]:text-lax-fg",
          // Sonner's spinner keeps its light-theme grey, faint on the dark raised surface.
          loader: "[&_.sonner-loading-bar]:bg-lax-muted!",
          success: "[&_[data-icon]]:text-lax-success-dot",
          error: "[&_[data-icon]]:text-lax-danger-dot",
        },
      }}
    />
  );
}
