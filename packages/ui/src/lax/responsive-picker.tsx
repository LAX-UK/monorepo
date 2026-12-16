"use client";

import * as React from "react";
import { useMinWidthMd } from "../hooks/use-media-query.js";
import { Drawer, DrawerTitle } from "./drawer.js";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.js";

export type ResponsivePickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The control that opens the panel; it is wired as the trigger of whichever overlay is mounted. */
  trigger: React.ReactElement;
  /** Names the bottom sheet below `md` (visually hidden); the popover is named by `popoverLabel`. */
  sheetTitle: string;
  /** The panel's contents, shared by both modes. */
  children: React.ReactNode;
  /** The id the trigger's `aria-controls` points at; set on the mounted panel in both modes. */
  contentId: string;
  popoverLabel?: string;
  popoverAlign?: "start" | "center" | "end";
  popoverClassName?: string;
};

/**
 * The lax counterpart of `ResponsivePickerShell`: an anchored popover from `md` up and a bottom
 * `Drawer` below it, mounting only one overlay at a time (a portaled sheet cannot rely on CSS
 * `md:hidden`). Until the width is measured only the trigger renders, disabled and busy, so the
 * wrong overlay never mounts during hydration. Crossing `md` while open closes the panel.
 */
export function ResponsivePicker({
  open,
  onOpenChange,
  trigger,
  sheetTitle,
  children,
  contentId,
  popoverLabel,
  popoverAlign = "start",
  popoverClassName,
}: ResponsivePickerProps) {
  const isDesktop = useMinWidthMd();
  const previous = React.useRef(isDesktop);

  React.useEffect(() => {
    if (previous.current !== null && isDesktop !== null && previous.current !== isDesktop && open) {
      onOpenChange(false);
    }
    previous.current = isDesktop;
  }, [isDesktop, open, onOpenChange]);

  if (isDesktop === null) {
    return React.cloneElement(trigger as React.ReactElement<Record<string, unknown>>, {
      disabled: true,
      "aria-busy": true,
    });
  }

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          id={contentId}
          align={popoverAlign}
          aria-label={popoverLabel ?? sheetTitle}
          className={popoverClassName}
        >
          {children}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="bottom"
      trigger={trigger}
      header={<DrawerTitle className="sr-only">{sheetTitle}</DrawerTitle>}
      className="gap-0 p-0 pt-8 pb-[env(safe-area-inset-bottom)]"
      closeLabel="Close"
      contentId={contentId}
    >
      {children}
    </Drawer>
  );
}
