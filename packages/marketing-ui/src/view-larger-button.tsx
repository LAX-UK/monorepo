"use client";

import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { Maximize2 } from "lucide-react";
import type { MouseEvent } from "react";

export type ViewLargerButtonProps = {
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Where the button sits on its stage; it is not positioned by default. */
  className?: string;
};

/**
 * The one "View larger" button that opens a picture in the full-screen viewer: a small secondary
 * button with an expand icon and the words, so the action is named on screen and not only to a
 * screen reader. The page places it on its stage. It is the outline look (the design's secondary
 * button) on a page-colour fill, so its 3:1 edge reads against the page colour even over a light
 * photograph; both apps get the same look.
 */
export function ViewLargerButton({ className, onClick }: ViewLargerButtonProps) {
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<Maximize2 aria-hidden />}
      onClick={onClick}
      aria-haspopup="dialog"
      className={cn("bg-lax-canvas", className)}
    >
      View larger
    </Button>
  );
}
