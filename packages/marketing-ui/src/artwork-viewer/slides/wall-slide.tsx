"use client";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { Frame } from "lucide-react";
import { useEffect } from "react";
import { VIEWER_COPY } from "../viewer-copy.js";
import type { WallSlide } from "../viewer-types.js";
import type { SlideContentProps } from "./slide-types.js";

/**
 * The wall view. The scene itself is drawn by a later change; until then the slide holds the
 * hatched placeholder and a line saying so.
 */
export function WallSlideContent({ onStatusChange }: SlideContentProps<WallSlide>) {
  useEffect(() => {
    onStatusChange("ready");
  }, [onStatusChange]);

  return (
    <div data-viewer-state="wall" className="absolute inset-0">
      <MediaPlaceholder decorative fill tone="auto" />
      <p className="absolute inset-x-0 bottom-4 px-4 text-center text-lax-ui text-lax-muted">
        {VIEWER_COPY.wallSoon}
      </p>
    </div>
  );
}

export function WallSlideThumb() {
  return (
    <span className="flex size-full items-center justify-center">
      <Frame aria-hidden className="size-5 text-lax-fg" />
    </span>
  );
}
