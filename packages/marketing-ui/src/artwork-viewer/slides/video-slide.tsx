"use client";

import { Play } from "lucide-react";
import { useEffect } from "react";
import { ResponsiveImg } from "../../media/responsive-img.js";
import type { VideoSlide } from "../viewer-types.js";
import type { SlideContentProps, SlideThumbProps } from "./slide-types.js";

/**
 * Native controls and its poster; there is no zoom on a video. Its caption is the viewer's own
 * caption line, so it is not drawn twice.
 */
export function VideoSlideContent({ slide, onStatusChange }: SlideContentProps<VideoSlide>) {
  useEffect(() => {
    onStatusChange("ready");
  }, [onStatusChange]);

  return (
    // On a desktop the arrows sit in columns either side of the stage; the video stays between them.
    <div className="absolute inset-0 flex items-center justify-center md:px-20">
      {/* biome-ignore lint/a11y/useMediaCaption: the work's captions arrive with its own track when it has one. */}
      <video
        controls
        playsInline
        preload="metadata"
        src={slide.src}
        poster={slide.poster}
        className="size-full object-contain"
      />
    </div>
  );
}

export function VideoSlideThumb({ slide }: SlideThumbProps<VideoSlide>) {
  return (
    <span className="relative block size-full">
      {slide.poster ? (
        <ResponsiveImg
          src={slide.poster}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-full object-contain"
        />
      ) : null}
      <span className="absolute inset-0 flex items-center justify-center">
        <Play aria-hidden className="size-5 fill-current text-lax-fg" />
      </span>
    </span>
  );
}
