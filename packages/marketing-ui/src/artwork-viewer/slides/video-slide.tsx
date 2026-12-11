"use client";

import { Play } from "lucide-react";
import { useEffect } from "react";
import { ResponsiveImg } from "../../media/responsive-img.js";
import type { VideoSlide } from "../viewer-types.js";
import type { SlideContentProps, SlideThumbProps } from "./slide-types.js";

/** Native controls, its poster, and its caption; there is no zoom on a video. */
export function VideoSlideContent({ slide, onStatusChange }: SlideContentProps<VideoSlide>) {
  useEffect(() => {
    onStatusChange("ready");
  }, [onStatusChange]);

  return (
    <figure className="absolute inset-0 m-0 flex flex-col items-center justify-center gap-3">
      {/* biome-ignore lint/a11y/useMediaCaption: the work's captions arrive with its own track when it has one. */}
      <video
        controls
        playsInline
        preload="metadata"
        src={slide.src}
        poster={slide.poster}
        className="min-h-0 w-full flex-1 object-contain"
      />
      {slide.caption ? (
        <figcaption className="px-4 text-center text-lax-ui text-lax-muted">
          {slide.caption}
        </figcaption>
      ) : null}
    </figure>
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
