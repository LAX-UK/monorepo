"use client";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { Button } from "@auction/ui/lax";
import { useCallback, useEffect, useRef, useState } from "react";
import { ResponsiveImg } from "../../media/responsive-img.js";
import { VIEWER_COPY } from "../viewer-copy.js";
import type { ImageSlide } from "../viewer-types.js";
import type { SlideContentProps, SlideThumbProps } from "./slide-types.js";

/** True unless the browser reports no connection; listens for it coming back. */
function useNavigatorOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** What shows while the picture loads: its blurred preview, else its colour, else the hatch. */
function LoadingGround({ slide }: { slide: ImageSlide }) {
  if (slide.blurDataURL) {
    return (
      <div aria-hidden data-viewer-ground="blur" className="absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0 scale-110 bg-cover bg-center blur-2xl"
          style={{ backgroundImage: `url("${slide.blurDataURL}")` }}
        />
      </div>
    );
  }
  if (slide.plate) {
    return (
      <div
        aria-hidden
        data-viewer-ground="plate"
        className="absolute inset-0"
        style={{ backgroundColor: slide.plate }}
      />
    );
  }
  return (
    <div aria-hidden data-viewer-ground="hatch" className="absolute inset-0">
      <MediaPlaceholder decorative fill tone="auto" />
    </div>
  );
}

function FailedState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      data-viewer-state="failed"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center"
    >
      <div aria-hidden className="absolute inset-0">
        <MediaPlaceholder decorative fill tone="auto" />
      </div>
      <p className="relative max-w-[20rem] rounded-lax-control bg-lax-canvas px-3 py-2 text-lax-ui text-lax-fg">
        {VIEWER_COPY.failed}
      </p>
      <Button variant="secondary" size="lg" className="relative" onClick={onRetry}>
        {VIEWER_COPY.retry}
      </Button>
    </div>
  );
}

function OfflineState() {
  return (
    <div
      data-viewer-state="offline"
      className="absolute inset-0 flex items-center justify-center p-4 text-center"
    >
      <div aria-hidden className="absolute inset-0">
        <MediaPlaceholder decorative fill tone="auto" />
      </div>
      <output className="relative max-w-[20rem] rounded-lax-control bg-lax-canvas px-3 py-2 text-lax-ui text-lax-fg">
        {VIEWER_COPY.offline}
      </output>
    </div>
  );
}

/** One try at the picture. A new `key` is a new try: the load and failure state start over. */
function ImagePicture({
  slide,
  zoomed,
  onNaturalSize,
  onOriginalWidth,
  onStatusChange,
  onRetry,
}: SlideContentProps<ImageSlide> & { onRetry: () => void }) {
  const { failed, ref, onError } = useImageFailed(slide.src);
  const online = useNavigatorOnline();
  const [loaded, setLoaded] = useState(false);
  const [zoomLoaded, setZoomLoaded] = useState(false);

  const status = failed ? "failed" : loaded ? "ready" : "loading";
  useEffect(() => {
    onStatusChange(status);
  }, [status, onStatusChange]);

  // The connection came back after the picture failed to arrive: try again by itself.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && failed) onRetry();
    wasOnline.current = online;
  }, [online, failed, onRetry]);

  const handleLoad = useCallback(
    (event: { currentTarget: HTMLImageElement }) => {
      const img = event.currentTarget;
      setLoaded(true);
      if (img.naturalWidth > 0)
        onNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    },
    [onNaturalSize],
  );

  if (failed) return online ? <FailedState onRetry={onRetry} /> : <OfflineState />;

  return (
    <>
      {loaded ? null : <LoadingGround slide={slide} />}
      <img
        ref={ref}
        src={slide.src}
        alt={slide.alt}
        draggable={false}
        decoding="async"
        // The picture on show comes before the strip's thumbnails.
        fetchPriority="high"
        data-viewer-picture=""
        onLoad={handleLoad}
        onError={onError}
        className="absolute inset-0 size-full select-none object-contain transition-opacity duration-lax-enter"
        style={{ opacity: loaded ? 1 : 0 }}
      />
      {zoomed && slide.zoomSrc ? (
        // The original file, laid over the fitted one once it has arrived.
        <img
          src={slide.zoomSrc}
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          data-viewer-picture=""
          data-viewer-original=""
          onLoad={(event) => {
            setZoomLoaded(true);
            onOriginalWidth(event.currentTarget.naturalWidth);
          }}
          className="absolute inset-0 size-full select-none object-contain transition-opacity duration-lax-enter"
          style={{ opacity: zoomLoaded ? 1 : 0 }}
        />
      ) : null}
      {!online && !loaded ? <OfflineState /> : null}
    </>
  );
}

export function ImageSlideContent(props: SlideContentProps<ImageSlide>) {
  const [attempt, setAttempt] = useState(0);
  return (
    <ImagePicture
      key={`${props.slide.src}:${attempt}`}
      {...props}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );
}

export function ImageSlideThumb({ slide }: SlideThumbProps<ImageSlide>) {
  return (
    <ResponsiveImg
      src={slide.thumbSrc ?? slide.src}
      alt=""
      loading="lazy"
      draggable={false}
      className="size-full object-contain"
    />
  );
}
